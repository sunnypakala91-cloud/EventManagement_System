const { pool } = require("../db");
const { issueRegistrationPass, revokeRegistrationPass } = require("../services/qrPassService");

/**
 * Student: Register for an event
 */
const registerForEvent = async (req, res) => {
    try {
        const { eventId } = req.params;
        const userId = req.user.id;

        // 1. Check if event exists
        const [events] = await pool.query(
            `SELECT event_id, event_name, status, registration_deadline, max_participants 
             FROM events WHERE event_id = ?`,
            [eventId]
        );

        if (events.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Event not found."
            });
        }

        const event = events[0];

        // 2. Check event status
        if (event.status === "Cancelled") {
            return res.status(400).json({
                success: false,
                message: "Registration failed. This event has been cancelled by the administration."
            });
        }
        if (event.status === "Completed") {
            return res.status(400).json({
                success: false,
                message: "Registration closed. This event has already taken place."
            });
        }

        // 3. Check registration deadline
        const todayStr = new Date().toISOString().split("T")[0];
        const deadlineStr = new Date(event.registration_deadline).toISOString().split("T")[0];
        if (todayStr > deadlineStr) {
            return res.status(400).json({
                success: false,
                message: `Registration deadline (${deadlineStr}) has passed for this event.`
            });
        }

        // 4. Check if student is already registered
        const [existingReg] = await pool.query(
            "SELECT registration_id, status FROM registrations WHERE event_id = ? AND user_id = ?",
            [eventId, userId]
        );

        if (existingReg.length > 0) {
            if (existingReg[0].status === "Confirmed") {
                return res.status(400).json({
                    success: false,
                    message: "You are already registered for this event."
                });
            } else if (existingReg[0].status === "Cancelled") {
                // Check seats before reactivating
                const [seatCheck] = await pool.query(
                    "SELECT COUNT(*) AS count FROM registrations WHERE event_id = ? AND status != 'Cancelled'",
                    [eventId]
                );
                if (seatCheck[0].count >= event.max_participants) {
                    return res.status(400).json({
                        success: false,
                        message: "Registration full. This event has reached maximum participant capacity."
                    });
                }

                // Reactivate and re-issue the QR pass
                await pool.query(
                    "UPDATE registrations SET status = 'Confirmed', registration_date = CURRENT_TIMESTAMP WHERE registration_id = ?",
                    [existingReg[0].registration_id]
                );
                await issueRegistrationPass({
                    registrationId: existingReg[0].registration_id,
                    eventId: event.event_id,
                    userId
                });

                return res.status(200).json({
                    success: true,
                    message: `Registration confirmed for "${event.event_name}"!`,
                    registrationId: existingReg[0].registration_id
                });
            } else {
                // Status is "Attended" — the student already participated.
                return res.status(400).json({
                    success: false,
                    message: "You have already attended this event, so you cannot register for it again."
                });
            }
        }

        // 5. Check if event is full
        const [seatCheck] = await pool.query(
            "SELECT COUNT(*) AS count FROM registrations WHERE event_id = ? AND status != 'Cancelled'",
            [eventId]
        );

        if (seatCheck[0].count >= event.max_participants) {
            return res.status(400).json({
                success: false,
                message: "Registration full. This event has reached maximum participant capacity."
            });
        }

        // 6. Create registration + issue its QR entry pass
        const [insertResult] = await pool.query(
            "INSERT INTO registrations (event_id, user_id, status) VALUES (?, ?, 'Confirmed')",
            [eventId, userId]
        );

        await issueRegistrationPass({
            registrationId: insertResult.insertId,
            eventId: event.event_id,
            userId
        });

        return res.status(201).json({
            success: true,
            message: `Congratulations! You have successfully registered for "${event.event_name}".`,
            registrationId: insertResult.insertId
        });
    } catch (error) {
        console.error("RegisterForEvent Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to process event registration."
        });
    }
};

/**
 * Student: Get personal registered events
 */
const getMyRegistrations = async (req, res) => {
    try {
        const userId = req.user.id;

        const [registrations] = await pool.query(
            `SELECT 
                r.registration_id,
                r.registration_date,
                r.status AS registration_status,
                e.event_id,
                e.event_name,
                e.category,
                e.description,
                DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
                e.event_time,
                e.venue,
                e.organizer,
                e.status AS event_status,
                a.checked_in_at,
                (SELECT COUNT(*) FROM feedback f WHERE f.event_id = e.event_id AND f.user_id = ?) AS feedback_submitted
            FROM registrations r
            JOIN events e ON r.event_id = e.event_id
            LEFT JOIN attendance a ON a.registration_id = r.registration_id
            WHERE r.user_id = ?
            ORDER BY e.event_date DESC`,
            [userId, userId]
        );

        return res.status(200).json({
            success: true,
            total: registrations.length,
            registrations: registrations.map(reg => ({
                ...reg,
                pass_available: reg.registration_status !== "Cancelled",
                attended: Boolean(reg.checked_in_at),
                feedback_submitted: Boolean(reg.feedback_submitted)
            }))
        });
    } catch (error) {
        console.error("GetMyRegistrations Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve registered events."
        });
    }
};

/**
 * Student: Cancel registration
 */
const cancelRegistration = async (req, res) => {
    try {
        const { registrationId } = req.params;
        const userId = req.user.id;

        // Verify registration belongs to user
        const [reg] = await pool.query(
            `SELECT r.registration_id, r.status, e.event_name, e.event_date 
             FROM registrations r
             JOIN events e ON r.event_id = e.event_id
             WHERE r.registration_id = ? AND r.user_id = ?`,
            [registrationId, userId]
        );

        if (reg.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Registration not found or unauthorized."
            });
        }

        if (reg[0].status === "Cancelled") {
            return res.status(400).json({
                success: false,
                message: "This registration has already been cancelled."
            });
        }

        if (reg[0].status === "Attended") {
            return res.status(400).json({
                success: false,
                message: "Attendance has already been recorded for this event, so the registration cannot be cancelled."
            });
        }

        // Update status to Cancelled and revoke the QR entry pass
        await pool.query("UPDATE registrations SET status = 'Cancelled' WHERE registration_id = ?", [registrationId]);
        await revokeRegistrationPass(registrationId);

        return res.status(200).json({
            success: true,
            message: `Registration for "${reg[0].event_name}" has been cancelled.`
        });
    } catch (error) {
        console.error("CancelRegistration Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to cancel registration."
        });
    }
};

/**
 * Admin: Get participants for a specific event
 */
const getEventParticipants = async (req, res) => {
    try {
        const { eventId } = req.params;
        const { search } = req.query;

        // Fetch event info
        const [events] = await pool.query("SELECT * FROM events WHERE event_id = ?", [eventId]);
        if (events.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Event not found."
            });
        }

        let query = `
            SELECT 
                r.registration_id,
                r.registration_date,
                r.status AS registration_status,
                u.id AS student_id,
                u.name AS student_name,
                u.email,
                u.phone,
                u.department,
                u.year
            FROM registrations r
            JOIN users u ON r.user_id = u.id
            WHERE r.event_id = ?
        `;
        const params = [eventId];

        if (search) {
            query += ` AND (u.name LIKE ? OR u.email LIKE ? OR u.department LIKE ?)`;
            const s = `%${search}%`;
            params.push(s, s, s);
        }

        query += ` ORDER BY r.registration_date DESC`;

        const [participants] = await pool.query(query, params);

        return res.status(200).json({
            success: true,
            event: events[0],
            total: participants.length,
            participants
        });
    } catch (error) {
        console.error("GetEventParticipants Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch event participants."
        });
    }
};

/**
 * Admin: Get all registrations across events
 */
const getAllRegistrations = async (req, res) => {
    try {
        const { eventId, status, search } = req.query;

        let query = `
            SELECT 
                r.registration_id,
                r.registration_date,
                r.status AS registration_status,
                u.id AS student_id,
                u.name AS student_name,
                u.email,
                u.phone,
                u.department,
                u.year,
                e.event_id,
                e.event_name,
                e.category,
                DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date
            FROM registrations r
            JOIN users u ON r.user_id = u.id
            JOIN events e ON r.event_id = e.event_id
            WHERE 1=1
        `;
        const params = [];

        if (eventId && eventId !== "all") {
            query += ` AND r.event_id = ?`;
            params.push(eventId);
        }

        if (status && status !== "all") {
            query += ` AND r.status = ?`;
            params.push(status);
        }

        if (search) {
            query += ` AND (u.name LIKE ? OR u.email LIKE ? OR e.event_name LIKE ? OR u.department LIKE ?)`;
            const s = `%${search}%`;
            params.push(s, s, s, s);
        }

        query += ` ORDER BY r.registration_date DESC`;

        const [registrations] = await pool.query(query, params);

        return res.status(200).json({
            success: true,
            total: registrations.length,
            registrations
        });
    } catch (error) {
        console.error("GetAllRegistrations Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch registrations."
        });
    }
};

/**
 * Admin: Update registration status
 */
const updateRegistrationStatus = async (req, res) => {
    try {
        const { registrationId } = req.params;
        const { status } = req.body;

        const validStatuses = ["Confirmed", "Cancelled", "Attended"];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: `Status must be one of: ${validStatuses.join(", ")}`
            });
        }

        const [result] = await pool.query(
            "UPDATE registrations SET status = ? WHERE registration_id = ?",
            [status, registrationId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Registration not found."
            });
        }

        // Keep the QR pass lifecycle aligned with registration status.
        if (status === "Cancelled") {
            await revokeRegistrationPass(registrationId);
        } else if (status === "Confirmed" || status === "Attended") {
            const [regRow] = await pool.query(
                "SELECT event_id, user_id FROM registrations WHERE registration_id = ?",
                [registrationId]
            );
            if (regRow.length > 0) {
                await issueRegistrationPass({
                    registrationId,
                    eventId: regRow[0].event_id,
                    userId: regRow[0].user_id
                });
            }
        }

        return res.status(200).json({
            success: true,
            message: `Registration status updated to "${status}".`
        });
    } catch (error) {
        console.error("UpdateRegistrationStatus Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to update registration status."
        });
    }
};

module.exports = {
    registerForEvent,
    getMyRegistrations,
    cancelRegistration,
    getEventParticipants,
    getAllRegistrations,
    updateRegistrationStatus
};
