const { pool } = require("../db");

/**
 * Get all events with filters, search, and dynamic seat/registration status
 */
const getEvents = async (req, res) => {
    try {
        const { search, category, status, dateFilter, sort } = req.query;
        const currentUserId = req.user ? req.user.id : null;

        let query = `
            SELECT 
                e.event_id,
                e.event_name,
                e.category,
                e.description,
                DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
                e.event_time,
                e.venue,
                e.organizer,
                DATE_FORMAT(e.registration_deadline, '%Y-%m-%d') AS registration_deadline,
                e.max_participants,
                e.image,
                e.status,
                e.created_at,
                (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.event_id AND r.status != 'Cancelled') AS registered_count,
                GREATEST(0, e.max_participants - (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.event_id AND r.status != 'Cancelled')) AS available_seats
                ${currentUserId ? `, (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.event_id AND r.user_id = ${mysqlEscape(currentUserId)} AND r.status != 'Cancelled') AS is_registered` : ", 0 AS is_registered"}
            FROM events e
            WHERE 1=1
        `;

        const params = [];

        if (search) {
            query += ` AND (e.event_name LIKE ? OR e.description LIKE ? OR e.venue LIKE ? OR e.organizer LIKE ?)`;
            const s = `%${search}%`;
            params.push(s, s, s, s);
        }

        if (category && category !== "all") {
            query += ` AND e.category = ?`;
            params.push(category);
        }

        if (status && status !== "all") {
            query += ` AND e.status = ?`;
            params.push(status);
        }

        if (dateFilter) {
            const today = new Date().toISOString().split("T")[0];
            if (dateFilter === "upcoming") {
                query += ` AND e.event_date >= ?`;
                params.push(today);
            } else if (dateFilter === "past") {
                query += ` AND e.event_date < ?`;
                params.push(today);
            } else if (dateFilter === "today") {
                query += ` AND e.event_date = ?`;
                params.push(today);
            }
        }

        if (sort === "deadline") {
            query += ` ORDER BY e.registration_deadline ASC`;
        } else if (sort === "seats") {
            query += ` ORDER BY available_seats ASC`;
        } else {
            query += ` ORDER BY e.event_date ASC, e.event_time ASC`;
        }

        const [events] = await pool.query(query, params);

        return res.status(200).json({
            success: true,
            total: events.length,
            events: events.map(e => ({
                ...e,
                is_registered: Boolean(e.is_registered)
            }))
        });
    } catch (error) {
        console.error("GetEvents Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch events."
        });
    }
};

/**
 * Get a single event by ID with detailed info
 */
const getEventById = async (req, res) => {
    try {
        const { id } = req.params;
        const currentUserId = req.user ? req.user.id : null;

        const [events] = await pool.query(
            `SELECT 
                e.event_id,
                e.event_name,
                e.category,
                e.description,
                DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
                e.event_time,
                e.venue,
                e.organizer,
                DATE_FORMAT(e.registration_deadline, '%Y-%m-%d') AS registration_deadline,
                e.max_participants,
                e.image,
                e.status,
                e.created_at,
                (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.event_id AND r.status != 'Cancelled') AS registered_count,
                GREATEST(0, e.max_participants - (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.event_id AND r.status != 'Cancelled')) AS available_seats
                ${currentUserId ? `, (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.event_id AND r.user_id = ? AND r.status != 'Cancelled') AS is_registered` : ""}
            FROM events e
            WHERE e.event_id = ?`,
            currentUserId ? [currentUserId, id] : [id]
        );

        if (events.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Event not found."
            });
        }

        const event = events[0];
        event.is_registered = Boolean(event.is_registered);

        return res.status(200).json({
            success: true,
            event
        });
    } catch (error) {
        console.error("GetEventById Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch event details."
        });
    }
};

/**
 * Admin: Create a new event
 */
const createEvent = async (req, res) => {
    try {
        const {
            event_name,
            category,
            description,
            event_date,
            event_time,
            venue,
            organizer,
            registration_deadline,
            max_participants,
            image,
            status
        } = req.body;

        if (!event_name || !category || !description || !event_date || !event_time || !venue || !organizer || !registration_deadline || !max_participants) {
            return res.status(400).json({
                success: false,
                message: "All required fields must be filled."
            });
        }

        const validCategories = ["Technical", "Cultural", "Sports", "Workshop", "Seminar", "Other"];
        if (!validCategories.includes(category)) {
            return res.status(400).json({
                success: false,
                message: `Invalid category. Must be one of: ${validCategories.join(", ")}`
            });
        }

        if (parseInt(max_participants, 10) <= 0) {
            return res.status(400).json({
                success: false,
                message: "Maximum participants must be greater than zero."
            });
        }

        // Deadline should be on or before event date
        if (new Date(registration_deadline) > new Date(event_date)) {
            return res.status(400).json({
                success: false,
                message: "Registration deadline cannot be after the event date."
            });
        }

        const defaultImage = "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=800&auto=format&fit=crop&q=80";

        const [result] = await pool.query(
            `INSERT INTO events 
            (event_name, category, description, event_date, event_time, venue, organizer, registration_deadline, max_participants, image, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                event_name.trim(),
                category,
                description.trim(),
                event_date,
                event_time,
                venue.trim(),
                organizer.trim(),
                registration_deadline,
                parseInt(max_participants, 10),
                image ? image.trim() : defaultImage,
                status || "Upcoming"
            ]
        );

        return res.status(201).json({
            success: true,
            message: "Event created successfully.",
            eventId: result.insertId
        });
    } catch (error) {
        console.error("CreateEvent Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to create event."
        });
    }
};

/**
 * Admin: Update an existing event
 */
const updateEvent = async (req, res) => {
    try {
        const { id } = req.params;
        const {
            event_name,
            category,
            description,
            event_date,
            event_time,
            venue,
            organizer,
            registration_deadline,
            max_participants,
            image,
            status
        } = req.body;

        // Check if event exists
        const [existing] = await pool.query("SELECT event_id FROM events WHERE event_id = ?", [id]);
        if (existing.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Event not found."
            });
        }

        if (registration_deadline && event_date && new Date(registration_deadline) > new Date(event_date)) {
            return res.status(400).json({
                success: false,
                message: "Registration deadline cannot be after the event date."
            });
        }

        await pool.query(
            `UPDATE events SET
                event_name = COALESCE(?, event_name),
                category = COALESCE(?, category),
                description = COALESCE(?, description),
                event_date = COALESCE(?, event_date),
                event_time = COALESCE(?, event_time),
                venue = COALESCE(?, venue),
                organizer = COALESCE(?, organizer),
                registration_deadline = COALESCE(?, registration_deadline),
                max_participants = COALESCE(?, max_participants),
                image = COALESCE(?, image),
                status = COALESCE(?, status)
            WHERE event_id = ?`,
            [
                event_name ? event_name.trim() : null,
                category || null,
                description ? description.trim() : null,
                event_date || null,
                event_time || null,
                venue ? venue.trim() : null,
                organizer ? organizer.trim() : null,
                registration_deadline || null,
                max_participants ? parseInt(max_participants, 10) : null,
                image ? image.trim() : null,
                status || null,
                id
            ]
        );

        return res.status(200).json({
            success: true,
            message: "Event updated successfully."
        });
    } catch (error) {
        console.error("UpdateEvent Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to update event."
        });
    }
};

/**
 * Admin: Delete an event
 */
const deleteEvent = async (req, res) => {
    try {
        const { id } = req.params;

        const [result] = await pool.query("DELETE FROM events WHERE event_id = ?", [id]);

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Event not found or already deleted."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Event deleted successfully along with associated registrations."
        });
    } catch (error) {
        console.error("DeleteEvent Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to delete event."
        });
    }
};

function mysqlEscape(val) {
    return typeof val === "number" ? val : `'${String(val).replace(/'/g, "''")}'`;
}

module.exports = {
    getEvents,
    getEventById,
    createEvent,
    updateEvent,
    deleteEvent
};
