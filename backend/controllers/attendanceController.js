/**
 * AttendanceController
 *
 * Secure QR-based event entry:
 *  - Issuing a student's QR pass (signed token + PNG data URL)
 *  - Verifying a scanned QR pass against the database
 *  - Recording attendance exactly once per registration
 *  - Attendance lists, statistics, search and CSV export for organizers
 *
 * Security notes:
 *  - All organizer endpoints are protected by requireRole("admin") at the route layer.
 *  - Student identity / registration ownership is always derived server-side from
 *    the authenticated JWT, never from the scanner or the request body.
 *  - Attendance uses a UNIQUE constraint on registration_id plus a transaction,
 *    so duplicate scans can never create duplicate attendance records.
 */
const { pool } = require("../db");
const { hashToken, verifyPassToken } = require("../services/passTokenService");
const { issueRegistrationPass, toQrDataUrl } = require("../services/qrPassService");

/**
 * GET /api/registrations/:registrationId/qr
 * Returns the QR entry pass for a confirmed registration.
 * The owning student (or an admin) may fetch it. Cancelled registrations get no pass.
 */
const getRegistrationPass = async (req, res) => {
    try {
        const registrationId = parseInt(req.params.registrationId, 10);
        if (!Number.isInteger(registrationId) || registrationId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid registration ID." });
        }

        const [rows] = await pool.query(
            `SELECT r.registration_id, r.event_id, r.user_id, r.status AS registration_status,
                    DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
                    TIMESTAMP(e.event_date, e.event_time) AS event_datetime,
                    e.event_name, e.category, e.venue, e.event_time,
                    u.name AS student_name, u.department, u.year
             FROM registrations r
             JOIN events e ON r.event_id = e.event_id
             JOIN users u ON r.user_id = u.id
             WHERE r.registration_id = ?`,
            [registrationId]
        );

        if (rows.length === 0) {
            return res.status(404).json({ success: false, message: "Registration not found." });
        }

        const reg = rows[0];

        // Authorization: students may only access their own pass.
        if (req.user.role === "student" && reg.user_id !== req.user.id) {
            return res.status(403).json({
                success: false,
                message: "Access denied. You can only view your own event passes."
            });
        }

        // Passes are only issued for live (non-cancelled) registrations.
        if (reg.registration_status === "Cancelled") {
            return res.status(403).json({
                success: false,
                message: "This registration has been cancelled, so no entry pass is available."
            });
        }

        const token = await issueRegistrationPass({
            registrationId: reg.registration_id,
            eventId: reg.event_id,
            userId: reg.user_id
        });

        const qrDataUrl = await toQrDataUrl(token);

        return res.status(200).json({
            success: true,
            registration: {
                registration_id: reg.registration_id,
                event_id: reg.event_id,
                event_name: reg.event_name,
                event_date: reg.event_date,
                event_time: reg.event_time,
                venue: reg.venue,
                category: reg.category,
                student_name: reg.student_name,
                department: reg.department,
                year: reg.year,
                registration_status: reg.registration_status
            },
            token,
            qrDataUrl
        });
    } catch (error) {
        console.error("GetRegistrationPass Error:", error);
        return res.status(500).json({ success: false, message: "Failed to generate the event pass." });
    }
};

/**
 * GET /api/attendance/events
 * Events the organizer may scan for. Restricted to admins by the route.
 */
const getScannerEvents = async (req, res) => {
    try {
        const [events] = await pool.query(
            `SELECT e.event_id, e.event_name, e.category,
                    DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
                    e.event_time, e.venue, e.status,
                    (SELECT COUNT(*) FROM registrations r
                      WHERE r.event_id = e.event_id AND r.status != 'Cancelled') AS registered_count
             FROM events e
             ORDER BY e.event_date DESC`
        );
        return res.status(200).json({ success: true, events });
    } catch (error) {
        console.error("GetScannerEvents Error:", error);
        return res.status(500).json({ success: false, message: "Failed to load events." });
    }
};

/**
 * POST /api/attendance/verify-qr
 * Body: { eventId, token }
 * Verifies a scanned QR pass and records attendance for the selected event.
 */
const verifyQr = async (req, res) => {
    try {
        const { eventId, token } = req.body;

        const parsedEventId = parseInt(eventId, 10);
        if (!Number.isInteger(parsedEventId) || parsedEventId <= 0) {
            return res.status(400).json({ success: false, status: "invalid_request", message: "A valid event is required." });
        }
        if (typeof token !== "string" || token.length === 0 || token.length > 512) {
            return res.status(400).json({ success: false, status: "invalid_qr", message: "No QR token received." });
        }

        const [events] = await pool.query(
            "SELECT event_id, event_name, status FROM events WHERE event_id = ?",
            [parsedEventId]
        );
        if (events.length === 0) {
            return res.status(404).json({ success: false, status: "invalid_request", message: "Selected event not found." });
        }
        if (events[0].status === "Cancelled") {
            return res.status(400).json({ success: false, status: "invalid_request", message: "This event has been cancelled." });
        }

        return await processCheckIn(req, res, parsedEventId, null, token);
    } catch (error) {
        console.error("VerifyQr Error:", error);
        return res.status(500).json({ success: false, status: "error", message: "Failed to verify the QR code." });
    }
};

/**
 * POST /api/attendance/manual-checkin
 * Body: { eventId, registrationId }
 * Fallback for organizers when no camera is available.
 */
const manualCheckin = async (req, res) => {
    try {
        const { eventId, registrationId } = req.body;

        const parsedEventId = parseInt(eventId, 10);
        const parsedRegistrationId = parseInt(registrationId, 10);
        if (!Number.isInteger(parsedEventId) || parsedEventId <= 0) {
            return res.status(400).json({ success: false, status: "invalid_request", message: "A valid event is required." });
        }
        if (!Number.isInteger(parsedRegistrationId) || parsedRegistrationId <= 0) {
            return res.status(400).json({ success: false, status: "invalid_request", message: "A valid registration ID is required." });
        }

        const [events] = await pool.query(
            "SELECT event_id, status FROM events WHERE event_id = ?",
            [parsedEventId]
        );
        if (events.length === 0) {
            return res.status(404).json({ success: false, status: "invalid_request", message: "Selected event not found." });
        }
        if (events[0].status === "Cancelled") {
            return res.status(400).json({ success: false, status: "invalid_request", message: "This event has been cancelled." });
        }

        return await processCheckIn(req, res, parsedEventId, parsedRegistrationId, null);
    } catch (error) {
        console.error("ManualCheckin Error:", error);
        return res.status(500).json({ success: false, status: "error", message: "Failed to record attendance." });
    }
};

/**
 * Shared check-in pipeline for both QR scanning and manual entry.
 * Enforces, in order:
 *   1. Registration exists.
 *   2. Registration is not cancelled.
 *   3. Registration belongs to the selected event.
 *   4. Not already checked in (DB unique constraint + transaction).
 */
async function processCheckIn(req, res, eventId, registrationId, token) {
    const reqUserId = req.user ? req.user.id : null;

    // Resolve the registration id, from a validated token or direct input.
    let targetRegId = registrationId;

    if (token !== null) {
        const claimedRegId = verifyPassToken(token);
        if (claimedRegId === null) {
            return res.status(400).json({
                success: false,
                status: "invalid_qr",
                message: "Invalid QR code. Please scan a genuine PBR VITS event pass."
            });
        }
        targetRegId = claimedRegId;
        // The token must also resolve to a pass stored in the database.
        const [passRows] = await pool.query(
            "SELECT registration_id, revoked_at FROM registration_qr_passes WHERE pass_token_hash = ?",
            [hashToken(token)]
        );
        if (passRows.length === 0 || passRows[0].registration_id !== targetRegId) {
            return res.status(400).json({
                success: false,
                status: "invalid_qr",
                message: "Invalid or revoked QR code."
            });
        }
        if (passRows[0].revoked_at) {
            return res.status(403).json({
                success: false,
                status: "revoked",
                message: "This pass has been revoked."
            });
        }
    }

    const [regs] = await pool.query(
        `SELECT r.registration_id, r.event_id, r.user_id, r.status AS registration_status,
                u.id AS student_id, u.name AS student_name, u.email, u.department, u.year,
                e.event_name
         FROM registrations r
         JOIN users u ON r.user_id = u.id
         JOIN events e ON r.event_id = e.event_id
         WHERE r.registration_id = ?`,
        [targetRegId]
    );

    if (regs.length === 0) {
        return res.status(404).json({
            success: false,
            status: "invalid_qr",
            message: "No registration matches this entry. Please verify the student is registered."
        });
    }

    const reg = regs[0];

    if (reg.registration_status === "Cancelled") {
        return res.status(400).json({
            success: false,
            status: "cancelled",
            message: "Entry denied: this registration has been cancelled.",
            student: { name: reg.student_name },
            registration_id: reg.registration_id
        });
    }

    if (reg.event_id !== eventId) {
        return res.status(400).json({
            success: false,
            status: "wrong_event",
            message: `This pass is for a different event ("${reg.event_name}") and cannot be used here.`,
            registration_id: reg.registration_id
        });
    }

    // Record attendance atomically.
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();

        const [attRows] = await conn.query(
            "SELECT attendance_id, checked_in_at FROM attendance WHERE registration_id = ? FOR UPDATE",
            [reg.registration_id]
        );

        if (attRows.length > 0) {
            await conn.commit();
            return res.status(200).json({
                success: true,
                status: "already_checked_in",
                message: `${reg.student_name} has already checked in.`,
                checked_in_at: attRows[0].checked_in_at,
                student: {
                    id: reg.student_id,
                    name: reg.student_name,
                    email: reg.email,
                    department: reg.department,
                    year: reg.year
                },
                registration: {
                    registration_id: reg.registration_id,
                    event_id: reg.event_id,
                    event_name: reg.event_name
                }
            });
        }

        await conn.query(
            "INSERT INTO attendance (registration_id, event_id, student_id, checked_in_by) VALUES (?, ?, ?, ?)",
            [reg.registration_id, reg.event_id, reg.student_id, reqUserId]
        );
        await conn.query(
            "UPDATE registrations SET status = 'Attended' WHERE registration_id = ? AND status != 'Attended'",
            [reg.registration_id]
        );

        await conn.commit();

        const [fresh] = await conn.query(
            "SELECT checked_in_at FROM attendance WHERE registration_id = ?",
            [reg.registration_id]
        );

        return res.status(201).json({
            success: true,
            status: "checked_in",
            message: `Entry granted for ${reg.student_name}.`,
            checked_in_at: fresh.length ? fresh[0].checked_in_at : new Date(),
            student: {
                id: reg.student_id,
                name: reg.student_name,
                email: reg.email,
                department: reg.department,
                year: reg.year
            },
            registration: {
                registration_id: reg.registration_id,
                event_id: reg.event_id,
                event_name: reg.event_name
            }
        });
    } catch (error) {
        await conn.rollback();
        if (error.code === "ER_DUP_ENTRY") {
            const [existing] = await conn.query(
                "SELECT checked_in_at FROM attendance WHERE registration_id = ?",
                [reg.registration_id]
            );
            return res.status(200).json({
                success: true,
                status: "already_checked_in",
                message: `${reg.student_name} has already checked in.`,
                checked_in_at: existing.length ? existing[0].checked_in_at : new Date()
            });
        }
        throw error;
    } finally {
        conn.release();
    }
}

/**
 * GET /api/attendance/events/:eventId
 * Full attendance roster for an event (searchable client side / via ?q=).
 */
const getEventAttendance = async (req, res) => {
    try {
        const eventId = parseInt(req.params.eventId, 10);
        if (!Number.isInteger(eventId) || eventId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid event ID." });
        }

        const [eventRows] = await pool.query(
            `SELECT event_id, event_name, category, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date,
                    venue, status FROM events WHERE event_id = ?`,
            [eventId]
        );
        if (eventRows.length === 0) {
            return res.status(404).json({ success: false, message: "Event not found." });
        }

        const { q } = req.query;
        let sql = `
            SELECT r.registration_id, r.registration_date,
                   r.status AS registration_status,
                   u.id AS student_id, u.name AS student_name, u.email, u.department, u.year,
                   a.checked_in_at, a.attendance_id, a.checked_in_by,
                   cu.name AS checked_in_by_name
            FROM registrations r
            JOIN users u ON r.user_id = u.id
            LEFT JOIN attendance a ON a.registration_id = r.registration_id
            LEFT JOIN users cu ON cu.id = a.checked_in_by
            WHERE r.event_id = ?`;
        const params = [eventId];

        if (q) {
            sql += ` AND (CAST(r.registration_id AS CHAR) LIKE ? OR u.name LIKE ? OR u.email LIKE ? OR u.department LIKE ?)`;
            const s = `%${q}%`;
            params.push(s, s, s, s);
        }

        sql += ` ORDER BY (a.checked_in_at IS NULL) ASC, a.checked_in_at DESC, u.name ASC LIMIT 500`;

        const [roster] = await pool.query(sql, params);

        return res.status(200).json({
            success: true,
            event: eventRows[0],
            total: roster.length,
            registrations: roster
        });
    } catch (error) {
        console.error("GetEventAttendance Error:", error);
        return res.status(500).json({ success: false, message: "Failed to load attendance." });
    }
};

/**
 * GET /api/attendance/events/:eventId/summary
 * Live statistics computed from the database for the selected event.
 */
const getEventSummary = async (req, res) => {
    try {
        const eventId = parseInt(req.params.eventId, 10);
        if (!Number.isInteger(eventId) || eventId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid event ID." });
        }

        const [eventRows] = await pool.query(
            `SELECT event_id, event_name, category, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date,
                    venue, status, max_participants FROM events WHERE event_id = ?`,
            [eventId]
        );
        if (eventRows.length === 0) {
            return res.status(404).json({ success: false, message: "Event not found." });
        }

        const [[counts]] = await pool.query(
            `SELECT
                (SELECT COUNT(*) FROM registrations r WHERE r.event_id = ? AND r.status != 'Cancelled') AS total_confirmed,
                (SELECT COUNT(*) FROM registrations r WHERE r.event_id = ? AND r.status = 'Cancelled') AS cancelled,
                (SELECT COUNT(*) FROM attendance a WHERE a.event_id = ?) AS checked_in`,
            [eventId, eventId, eventId]
        );

        const totalConfirmed = Number(counts.total_confirmed) || 0;
        const checkedIn = Number(counts.checked_in) || 0;
        const notCheckedIn = Math.max(totalConfirmed - checkedIn, 0);
        const percentage = totalConfirmed > 0 ? Math.round((checkedIn / totalConfirmed) * 100 * 100) / 100 : 0;

        return res.status(200).json({
            success: true,
            event: eventRows[0],
            summary: {
                total_confirmed: totalConfirmed,
                checked_in: checkedIn,
                not_checked_in: notCheckedIn,
                cancelled: Number(counts.cancelled) || 0,
                attendance_percentage: percentage
            }
        });
    } catch (error) {
        console.error("GetEventSummary Error:", error);
        return res.status(500).json({ success: false, message: "Failed to compute attendance summary." });
    }
};

/**
 * GET /api/attendance/events/:eventId/search?q=
 * Lightweight lookup used by the organizer fallback.
 */
const searchEventAttendees = async (req, res) => {
    try {
        const eventId = parseInt(req.params.eventId, 10);
        const query = (req.query.q || "").toString().trim();
        if (!Number.isInteger(eventId) || eventId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid event ID." });
        }

        if (!query) {
            return res.status(400).json({ success: false, message: "Enter a registration ID or student name to search." });
        }

        const [rows] = await pool.query(
            `SELECT r.registration_id, r.status AS registration_status,
                    u.id AS student_id, u.name AS student_name, u.email, u.department, u.year,
                    a.checked_in_at
             FROM registrations r
             JOIN users u ON r.user_id = u.id
             LEFT JOIN attendance a ON a.registration_id = r.registration_id
             WHERE r.event_id = ?
               AND (CAST(r.registration_id AS CHAR) LIKE ? OR u.name LIKE ? OR u.email LIKE ?)
             ORDER BY u.name ASC LIMIT 20`,
            [eventId, `%${query}%`, `%${query}%`, `%${query}%`]
        );

        return res.status(200).json({ success: true, results: rows });
    } catch (error) {
        console.error("SearchEventAttendees Error:", error);
        return res.status(500).json({ success: false, message: "Failed to search attendees." });
    }
};

/** CSV-safe cell encoding. */
function csvCell(value) {
    const str = value === null || value === undefined ? "" : String(value);
    if (/[",\r\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

/**
 * GET /api/attendance/events/:eventId/export
 * Downloads attendance records as CSV.
 */
const exportAttendanceCsv = async (req, res) => {
    try {
        const eventId = parseInt(req.params.eventId, 10);
        if (!Number.isInteger(eventId) || eventId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid event ID." });
        }

        const [eventRows] = await pool.query(
            "SELECT event_name FROM events WHERE event_id = ?",
            [eventId]
        );
        if (eventRows.length === 0) {
            return res.status(404).json({ success: false, message: "Event not found." });
        }

        const [roster] = await pool.query(
            `SELECT r.registration_id, r.status AS registration_status,
                    u.name AS student_name, u.email, u.department, u.year,
                    a.checked_in_at, a.checked_in_by, cu.name AS checked_in_by_name
             FROM registrations r
             JOIN users u ON r.user_id = u.id
             LEFT JOIN attendance a ON a.registration_id = r.registration_id
             LEFT JOIN users cu ON cu.id = a.checked_in_by
             WHERE r.event_id = ?
             ORDER BY u.name ASC`,
            [eventId]
        );

        const header = [
            "registration_id", "student_name", "email", "department", "year",
            "registration_status", "checked_in_at", "checked_in_by"
        ];
        const lines = [header.join(",")];
        roster.forEach(row => {
            lines.push([
                csvCell(row.registration_id),
                csvCell(row.student_name),
                csvCell(row.email),
                csvCell(row.department),
                csvCell(row.year),
                csvCell(row.registration_status),
                csvCell(row.checked_in_at ? new Date(row.checked_in_at).toLocaleString("en-IN") : "Not checked in"),
                csvCell(row.checked_in_by_name || "")
            ].join(","));
        });

        const filename = `attendance-event-${eventId}-${new Date().toISOString().split("T")[0]}.csv`;
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        return res.status(200).send(lines.join("\n"));
    } catch (error) {
        console.error("ExportAttendanceCsv Error:", error);
        return res.status(500).json({ success: false, message: "Failed to export attendance." });
    }
};

module.exports = {
    getRegistrationPass,
    getScannerEvents,
    verifyQr,
    manualCheckin,
    getEventAttendance,
    getEventSummary,
    searchEventAttendees,
    exportAttendanceCsv
};