const crypto = require("crypto");
const { pool } = require("../db");
const { generateCertificatePdf } = require("../services/certificateService");

/**
 * DIGITAL CERTIFICATES CONTROLLER
 *
 * Eligibility model: registration-based. A student is eligible for a
 * participation certificate when they hold a non-cancelled registration
 * for the event. The project has no independent attendance-verification
 * table, so eligibility is explicitly derived from registration status
 * ('Confirmed' or 'Attended'). No attendance claim is made.
 */

const ELIGIBLE_REG_STATUSES = ["Confirmed", "Attended"];

function parsePositiveInt(value) {
    const n = parseInt(value, 10);
    return Number.isInteger(n) && n > 0 ? n : null;
}

function buildCertificateNumber(id, issuedAt) {
    const year = new Date(issuedAt || Date.now()).getFullYear();
    return `PBRVITS/CERT/${year}/${String(id).padStart(6, "0")}`;
}

function sanitizeFilename(value) {
    return String(value || "certificate")
        .replace(/[^a-zA-Z0-9-_]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "");
}

/**
 * Admin: List all events with eligibility / issuance statistics.
 */
const getAdminEvents = async (req, res) => {
    try {
        const [events] = await pool.query(`
            SELECT
                e.event_id,
                e.event_name,
                e.category,
                DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
                e.venue,
                e.organizer,
                e.status,
                (SELECT COUNT(*) FROM registrations r
                    WHERE r.event_id = e.event_id AND r.status IN ('Confirmed','Attended')) AS eligible_count,
                (SELECT COUNT(*) FROM certificates c
                    WHERE c.event_id = e.event_id AND c.status = 'issued') AS issued_count,
                (SELECT COUNT(*) FROM certificates c
                    WHERE c.event_id = e.event_id AND c.status = 'revoked') AS revoked_count
            FROM events e
            ORDER BY e.event_date DESC, e.event_id DESC
        `);

        return res.status(200).json({ success: true, total: events.length, events });
    } catch (error) {
        console.error("Certificate getAdminEvents Error:", error);
        return res.status(500).json({ success: false, message: "Failed to fetch events for certificate issuance." });
    }
};

/**
 * Admin: List registered (eligible) students for an event.
 */
const getEventStudents = async (req, res) => {
    try {
        const eventId = parsePositiveInt(req.params.eventId);
        if (!eventId) {
            return res.status(400).json({ success: false, message: "A valid event id is required." });
        }

        const [events] = await pool.query("SELECT event_id, event_name, category, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date, venue, organizer FROM events WHERE event_id = ?", [eventId]);
        if (events.length === 0) {
            return res.status(404).json({ success: false, message: "Event not found." });
        }

        const [students] = await pool.query(`
            SELECT
                u.id AS student_id,
                u.name AS student_name,
                u.email,
                u.department,
                u.year,
                r.status AS registration_status,
                c.id AS certificate_id,
                c.certificate_number,
                c.status AS certificate_status,
                DATE_FORMAT(c.issued_at, '%Y-%m-%d %H:%i:%s') AS issued_at
            FROM registrations r
            JOIN users u ON r.user_id = u.id
            LEFT JOIN certificates c ON c.student_id = u.id AND c.event_id = r.event_id
            WHERE r.event_id = ? AND r.status IN ('Confirmed','Attended')
            ORDER BY u.name ASC
        `, [eventId]);

        return res.status(200).json({
            success: true,
            event: events[0],
            eligibility_basis: "registration",
            total: students.length,
            students: students.map(s => ({
                ...s,
                has_certificate: Boolean(s.certificate_id),
                certificate_status: s.certificate_status || null
            }))
        });
    } catch (error) {
        console.error("Certificate getEventStudents Error:", error);
        return res.status(500).json({ success: false, message: "Failed to fetch event participants." });
    }
};

/**
 * Validate a single student-event pair for certificate eligibility.
 * Returns { ok, code, message, student, event }.
 */
async function validateEligibility(conn, studentId, eventId) {
    const [events] = await conn.query("SELECT event_id, event_name FROM events WHERE event_id = ?", [eventId]);
    if (events.length === 0) {
        return { ok: false, code: 404, message: `Event ${eventId} not found.` };
    }

    const [students] = await conn.query("SELECT id, name, role FROM users WHERE id = ?", [studentId]);
    if (students.length === 0 || students[0].role !== "student") {
        return { ok: false, code: 404, message: `Student ${studentId} not found.` };
    }

    const [regs] = await conn.query(
        "SELECT registration_id, status FROM registrations WHERE event_id = ? AND user_id = ?",
        [eventId, studentId]
    );
    if (regs.length === 0) {
        return { ok: false, code: 400, message: `${students[0].name} is not registered for this event.` };
    }
    if (!ELIGIBLE_REG_STATUSES.includes(regs[0].status)) {
        return { ok: false, code: 400, message: `${students[0].name} has a cancelled registration and is not eligible.` };
    }

    return { ok: true, student: students[0], event: events[0] };
}

/**
 * Insert a certificate row and assign its human-readable number atomically.
 */
async function insertCertificate(conn, studentId, eventId, adminId) {
    const temp = `PENDING-${crypto.randomUUID()}`;
    const [result] = await conn.query(
        `INSERT INTO certificates (certificate_number, student_id, event_id, issued_by, status)
         VALUES (?, ?, ?, ?, 'issued')`,
        [temp, studentId, eventId, adminId]
    );
    const id = result.insertId;
    const number = buildCertificateNumber(id);
    await conn.query("UPDATE certificates SET certificate_number = ? WHERE id = ?", [number, id]);
    return { id, certificate_number: number };
}

/**
 * Admin: Issue a single certificate.
 */
const issueCertificate = async (req, res) => {
    const conn = await pool.getConnection();
    try {
        const studentId = parsePositiveInt(req.body.studentId);
        const eventId = parsePositiveInt(req.body.eventId);

        if (!studentId || !eventId) {
            return res.status(400).json({ success: false, message: "Valid studentId and eventId are required." });
        }

        await conn.beginTransaction();

        const check = await validateEligibility(conn, studentId, eventId);
        if (!check.ok) {
            await conn.rollback();
            return res.status(check.code).json({ success: false, message: check.message });
        }

        const [existing] = await conn.query(
            "SELECT id, certificate_number, status FROM certificates WHERE student_id = ? AND event_id = ?",
            [studentId, eventId]
        );
        if (existing.length > 0) {
            await conn.rollback();
            const label = existing[0].status === "revoked" ? "revoked" : "already issued";
            return res.status(409).json({
                success: false,
                message: `A certificate for this student and event already exists (${label}).`,
                certificate: existing[0]
            });
        }

        const created = await insertCertificate(conn, studentId, eventId, req.user.id);
        await conn.commit();

        return res.status(201).json({
            success: true,
            message: `Certificate issued to ${check.student.name}.`,
            certificate: {
                id: created.id,
                certificate_number: created.certificate_number,
                student_id: studentId,
                student_name: check.student.name,
                event_id: eventId,
                event_name: check.event.event_name,
                status: "issued"
            }
        });
    } catch (error) {
        try { await conn.rollback(); } catch (e) { /* ignore */ }
        console.error("IssueCertificate Error:", error);
        return res.status(500).json({ success: false, message: "Failed to issue certificate." });
    } finally {
        conn.release();
    }
};

/**
 * Admin: Issue certificates in bulk inside a single transaction.
 */
const issueBulkCertificates = async (req, res) => {
    const conn = await pool.getConnection();
    try {
        const eventId = parsePositiveInt(req.body.eventId);
        const rawIds = Array.isArray(req.body.studentIds) ? req.body.studentIds : [];

        if (!eventId) {
            return res.status(400).json({ success: false, message: "A valid eventId is required." });
        }
        if (rawIds.length === 0) {
            return res.status(400).json({ success: false, message: "At least one student must be selected." });
        }
        if (rawIds.length > 500) {
            return res.status(400).json({ success: false, message: "Bulk issuance is limited to 500 students per request." });
        }

        const studentIds = [...new Set(rawIds.map(parsePositiveInt).filter(Boolean))];
        if (studentIds.length === 0) {
            return res.status(400).json({ success: false, message: "No valid student ids supplied." });
        }

        await conn.beginTransaction();

        const [eventRows] = await conn.query("SELECT event_id, event_name FROM events WHERE event_id = ?", [eventId]);
        if (eventRows.length === 0) {
            await conn.rollback();
            return res.status(404).json({ success: false, message: "Event not found." });
        }

        const issued = [];
        const skipped = [];

        for (const studentId of studentIds) {
            const check = await validateEligibility(conn, studentId, eventId);
            if (!check.ok) {
                skipped.push({ studentId, reason: check.message });
                continue;
            }

            const [existing] = await conn.query(
                "SELECT id FROM certificates WHERE student_id = ? AND event_id = ?",
                [studentId, eventId]
            );
            if (existing.length > 0) {
                skipped.push({ studentId, reason: "Certificate already exists." });
                continue;
            }

            const created = await insertCertificate(conn, studentId, eventId, req.user.id);
            issued.push({
                studentId,
                studentName: check.student.name,
                certificateId: created.id,
                certificateNumber: created.certificate_number
            });
        }

        await conn.commit();

        return res.status(201).json({
            success: true,
            message: `Issued ${issued.length} certificate(s); skipped ${skipped.length}.`,
            event: eventRows[0],
            issuedCount: issued.length,
            skippedCount: skipped.length,
            issued,
            skipped
        });
    } catch (error) {
        try { await conn.rollback(); } catch (e) { /* ignore */ }
        console.error("IssueBulkCertificates Error:", error);
        return res.status(500).json({ success: false, message: "Failed to process bulk certificate issuance." });
    } finally {
        conn.release();
    }
};

/**
 * Admin: List all issued / revoked certificates with filters.
 */
const listAdminCertificates = async (req, res) => {
    try {
        const { search, eventId, status, dateFrom, dateTo } = req.query;

        let query = `
            SELECT
                c.id,
                c.certificate_number,
                c.status,
                DATE_FORMAT(c.issued_at, '%Y-%m-%d %H:%i:%s') AS issued_at,
                DATE_FORMAT(c.revoked_at, '%Y-%m-%d %H:%i:%s') AS revoked_at,
                c.revocation_reason,
                u.id AS student_id,
                u.name AS student_name,
                u.email,
                u.department,
                u.year,
                e.event_id,
                e.event_name,
                e.category,
                DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
                a.name AS issued_by_name
            FROM certificates c
            JOIN users u ON c.student_id = u.id
            JOIN events e ON c.event_id = e.event_id
            LEFT JOIN users a ON c.issued_by = a.id
            WHERE 1=1
        `;
        const params = [];

        if (search) {
            const s = `%${search}%`;
            query += ` AND (u.name LIKE ? OR u.email LIKE ? OR e.event_name LIKE ? OR c.certificate_number LIKE ?)`;
            params.push(s, s, s, s);
        }
        if (eventId && eventId !== "all") {
            const parsed = parsePositiveInt(eventId);
            if (!parsed) {
                return res.status(400).json({ success: false, message: "Invalid event filter." });
            }
            query += ` AND c.event_id = ?`;
            params.push(parsed);
        }
        if (status && status !== "all") {
            if (!["issued", "revoked"].includes(status)) {
                return res.status(400).json({ success: false, message: "Invalid status filter." });
            }
            query += ` AND c.status = ?`;
            params.push(status);
        }
        if (dateFrom) {
            query += ` AND DATE(c.issued_at) >= ?`;
            params.push(dateFrom);
        }
        if (dateTo) {
            query += ` AND DATE(c.issued_at) <= ?`;
            params.push(dateTo);
        }

        query += ` ORDER BY c.issued_at DESC, c.id DESC`;

        const [certificates] = await pool.query(query, params);

        return res.status(200).json({ success: true, total: certificates.length, certificates });
    } catch (error) {
        console.error("ListAdminCertificates Error:", error);
        return res.status(500).json({ success: false, message: "Failed to fetch certificates." });
    }
};

/**
 * Admin: Issuance statistics.
 */
const getCertificateStats = async (req, res) => {
    try {
        const [[totals]] = await pool.query(`
            SELECT
                COUNT(*) AS total,
                SUM(status = 'issued') AS issued,
                SUM(status = 'revoked') AS revoked
            FROM certificates
        `);
        const [[today]] = await pool.query(
            "SELECT COUNT(*) AS count FROM certificates WHERE DATE(issued_at) = CURDATE()"
        );
        const [[eventsCovered]] = await pool.query(
            "SELECT COUNT(DISTINCT event_id) AS count FROM certificates"
        );
        const [[studentsCovered]] = await pool.query(
            "SELECT COUNT(DISTINCT student_id) AS count FROM certificates"
        );

        return res.status(200).json({
            success: true,
            stats: {
                total: Number(totals.total) || 0,
                issued: Number(totals.issued) || 0,
                revoked: Number(totals.revoked) || 0,
                issuedToday: Number(today.count) || 0,
                eventsCovered: Number(eventsCovered.count) || 0,
                studentsCovered: Number(studentsCovered.count) || 0
            }
        });
    } catch (error) {
        console.error("GetCertificateStats Error:", error);
        return res.status(500).json({ success: false, message: "Failed to load certificate statistics." });
    }
};

/**
 * Admin: Revoke a certificate with a mandatory reason.
 */
const revokeCertificate = async (req, res) => {
    try {
        const certificateId = parsePositiveInt(req.params.certificateId);
        const reason = (req.body.reason || "").trim();

        if (!certificateId) {
            return res.status(400).json({ success: false, message: "A valid certificate id is required." });
        }
        if (reason.length < 5) {
            return res.status(400).json({ success: false, message: "A revocation reason of at least 5 characters is required." });
        }

        const [rows] = await pool.query(
            "SELECT id, status FROM certificates WHERE id = ?",
            [certificateId]
        );
        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: "Certificate not found." });
        }
        if (rows[0].status === "revoked") {
            return res.status(400).json({ success: false, message: "This certificate has already been revoked." });
        }

        await pool.query(
            `UPDATE certificates
             SET status = 'revoked', revoked_at = CURRENT_TIMESTAMP, revoked_by = ?, revocation_reason = ?
             WHERE id = ?`,
            [req.user.id, reason, certificateId]
        );

        return res.status(200).json({ success: true, message: "Certificate revoked successfully." });
    } catch (error) {
        console.error("RevokeCertificate Error:", error);
        return res.status(500).json({ success: false, message: "Failed to revoke certificate." });
    }
};

/**
 * Student: List certificates belonging to the authenticated account.
 */
const getMyCertificates = async (req, res) => {
    try {
        const { search, status } = req.query;
        const studentId = req.user.id;

        let query = `
            SELECT
                c.id,
                c.certificate_number,
                c.status,
                DATE_FORMAT(c.issued_at, '%Y-%m-%d %H:%i:%s') AS issued_at,
                DATE_FORMAT(c.revoked_at, '%Y-%m-%d %H:%i:%s') AS revoked_at,
                c.revocation_reason,
                e.event_id,
                e.event_name,
                e.category,
                DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
                e.venue,
                e.organizer
            FROM certificates c
            JOIN events e ON c.event_id = e.event_id
            WHERE c.student_id = ?
        `;
        const params = [studentId];

        if (search) {
            const s = `%${search}%`;
            query += ` AND (e.event_name LIKE ? OR c.certificate_number LIKE ?)`;
            params.push(s, s);
        }
        if (status && status !== "all") {
            if (!["issued", "revoked"].includes(status)) {
                return res.status(400).json({ success: false, message: "Invalid status filter." });
            }
            query += ` AND c.status = ?`;
            params.push(status);
        }

        query += ` ORDER BY c.issued_at DESC, c.id DESC`;

        const [certificates] = await pool.query(query, params);

        return res.status(200).json({
            success: true,
            total: certificates.length,
            student: { id: req.user.id, name: req.user.name },
            certificates
        });
    } catch (error) {
        console.error("GetMyCertificates Error:", error);
        return res.status(500).json({ success: false, message: "Failed to fetch your certificates." });
    }
};

/**
 * Shared: Load a certificate record for PDF rendering.
 */
async function loadCertificateById(certificateId) {
    const [rows] = await pool.query(`
        SELECT
            c.id,
            c.certificate_number,
            c.status,
            c.revocation_reason,
            DATE_FORMAT(c.issued_at, '%Y-%m-%d %H:%i:%s') AS issued_at,
            c.student_id,
            u.name AS student_name,
            u.department,
            e.event_id,
            e.event_name,
            DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
            e.venue,
            e.organizer
        FROM certificates c
        JOIN users u ON c.student_id = u.id
        JOIN events e ON c.event_id = e.event_id
        WHERE c.id = ?
    `, [certificateId]);
    return rows[0] || null;
}

/**
 * Admin: Preview a certificate before issuance (no database record created).
 * Accepts studentId + eventId and renders the certificate PDF with a PREVIEW
 * watermark. If a certificate already exists, its real record is rendered.
 */
const previewCertificate = async (req, res) => {
    const conn = await pool.getConnection();
    try {
        const studentId = parsePositiveInt(req.query.studentId);
        const eventId = parsePositiveInt(req.query.eventId);
        if (!studentId || !eventId) {
            return res.status(400).json({ success: false, message: "Valid studentId and eventId are required." });
        }

        const check = await validateEligibility(conn, studentId, eventId);
        if (!check.ok) {
            return res.status(check.code).json({ success: false, message: check.message });
        }

        const [existing] = await conn.query(
            `SELECT c.id, c.certificate_number, c.status,
                    DATE_FORMAT(c.issued_at, '%Y-%m-%d %H:%i:%s') AS issued_at,
                    c.revocation_reason
             FROM certificates c WHERE c.student_id = ? AND c.event_id = ?`,
            [studentId, eventId]
        );

        const [details] = await conn.query(
            "SELECT name, department FROM users WHERE id = ?", [studentId]
        );
        const [eventDetails] = await conn.query(
            "SELECT event_name, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date, venue, organizer FROM events WHERE event_id = ?",
            [eventId]
        );

        const cert = existing[0];
        const pdfBuffer = await generateCertificatePdf({
            studentName: details[0].name,
            department: details[0].department,
            eventName: eventDetails[0].event_name,
            eventDate: eventDetails[0].event_date,
            eventVenue: eventDetails[0].venue,
            eventOrganizer: eventDetails[0].organizer,
            certificateNumber: cert ? cert.certificate_number : "To be assigned on issuance",
            issuedAt: cert ? cert.issued_at : new Date(),
            status: cert ? cert.status : "issued",
            revocationReason: cert ? cert.revocation_reason : null,
            preview: !cert
        });

        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "inline; filename=\"certificate-preview.pdf\"");
        res.setHeader("Cache-Control", "private, no-store");
        return res.status(200).send(pdfBuffer);
    } catch (error) {
        console.error("PreviewCertificate Error:", error);
        return res.status(500).json({ success: false, message: "Failed to generate certificate preview." });
    } finally {
        conn.release();
    }
};

/**
 * Admin OR owning student: Download certificate as PDF.
 * Enforces IDOR protection: students may only download their own certificate.
 */
const downloadCertificate = async (req, res) => {
    try {
        const certificateId = parsePositiveInt(req.params.certificateId);
        if (!certificateId) {
            return res.status(400).json({ success: false, message: "A valid certificate id is required." });
        }

        const cert = await loadCertificateById(certificateId);
        if (!cert) {
            return res.status(404).json({ success: false, message: "Certificate not found." });
        }

        const isAdmin = req.user.role === "admin";
        const isOwner = cert.student_id === req.user.id;
        if (!isAdmin && !isOwner) {
            return res.status(403).json({ success: false, message: "You are not authorized to access this certificate." });
        }

        const pdfBuffer = await generateCertificatePdf({
            studentName: cert.student_name,
            department: cert.department,
            eventName: cert.event_name,
            eventDate: cert.event_date,
            eventVenue: cert.venue,
            eventOrganizer: cert.organizer,
            certificateNumber: cert.certificate_number,
            issuedAt: cert.issued_at,
            status: cert.status,
            revocationReason: cert.revocation_reason
        });

        const filename = `PBRVITS-Certificate-${sanitizeFilename(cert.certificate_number)}.pdf`;
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.setHeader("Content-Length", pdfBuffer.length);
        res.setHeader("Cache-Control", "private, no-store");
        return res.status(200).send(pdfBuffer);
    } catch (error) {
        console.error("DownloadCertificate Error:", error);
        return res.status(500).json({ success: false, message: "Failed to generate certificate PDF." });
    }
};

module.exports = {
    getAdminEvents,
    getEventStudents,
    issueCertificate,
    issueBulkCertificates,
    listAdminCertificates,
    getCertificateStats,
    revokeCertificate,
    getMyCertificates,
    previewCertificate,
    downloadCertificate
};
