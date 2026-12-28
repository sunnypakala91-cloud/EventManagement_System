const { pool } = require("../db");

/**
 * Student: Submit feedback for an event
 */
const submitFeedback = async (req, res) => {
    try {
        const { event_id, rating, comments } = req.body;
        const userId = req.user.id;

        if (!event_id || !rating || !comments) {
            return res.status(400).json({
                success: false,
                message: "Event, rating (1-5), and comments are required."
            });
        }

        const numRating = parseInt(rating, 10);
        if (isNaN(numRating) || numRating < 1 || numRating > 5) {
            return res.status(400).json({
                success: false,
                message: "Rating must be an integer between 1 and 5."
            });
        }

        // Check if student was registered for this event
        const [registration] = await pool.query(
            "SELECT registration_id FROM registrations WHERE event_id = ? AND user_id = ?",
            [event_id, userId]
        );

        if (registration.length === 0) {
            return res.status(403).json({
                success: false,
                message: "You can only submit feedback for events you have registered for."
            });
        }

        // Check if feedback already submitted
        const [existing] = await pool.query(
            "SELECT feedback_id FROM feedback WHERE event_id = ? AND user_id = ?",
            [event_id, userId]
        );

        if (existing.length > 0) {
            // Update existing feedback
            await pool.query(
                "UPDATE feedback SET rating = ?, comments = ?, submitted_at = CURRENT_TIMESTAMP WHERE feedback_id = ?",
                [numRating, comments.trim(), existing[0].feedback_id]
            );

            return res.status(200).json({
                success: true,
                message: "Your feedback has been updated successfully. Thank you!"
            });
        }

        // Insert new feedback
        const [result] = await pool.query(
            "INSERT INTO feedback (user_id, event_id, rating, comments) VALUES (?, ?, ?, ?)",
            [userId, event_id, numRating, comments.trim()]
        );

        return res.status(201).json({
            success: true,
            message: "Thank you! Your feedback has been submitted successfully.",
            feedbackId: result.insertId
        });
    } catch (error) {
        console.error("SubmitFeedback Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to submit feedback."
        });
    }
};

/**
 * Student: Get personal submitted feedback
 */
const getMyFeedback = async (req, res) => {
    try {
        const userId = req.user.id;

        const [feedbackList] = await pool.query(
            `SELECT 
                f.feedback_id,
                f.rating,
                f.comments,
                f.submitted_at,
                e.event_id,
                e.event_name,
                e.category,
                DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date
            FROM feedback f
            JOIN events e ON f.event_id = e.event_id
            WHERE f.user_id = ?
            ORDER BY f.submitted_at DESC`,
            [userId]
        );

        return res.status(200).json({
            success: true,
            total: feedbackList.length,
            feedback: feedbackList
        });
    } catch (error) {
        console.error("GetMyFeedback Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve your feedback."
        });
    }
};

/**
 * Admin: Get all feedback with filters
 */
const getAllFeedback = async (req, res) => {
    try {
        const { eventId, rating } = req.query;

        let query = `
            SELECT 
                f.feedback_id,
                f.rating,
                f.comments,
                f.submitted_at,
                DATE_FORMAT(f.submitted_at, '%d %b %Y, %h:%i %p') AS formatted_date,
                u.id AS student_id,
                u.name AS student_name,
                u.email AS student_email,
                u.department AS student_department,
                e.event_id,
                e.event_name,
                e.category
            FROM feedback f
            JOIN users u ON f.user_id = u.id
            JOIN events e ON f.event_id = e.event_id
            WHERE 1=1
        `;
        const params = [];

        if (eventId && eventId !== "all") {
            query += ` AND f.event_id = ?`;
            params.push(eventId);
        }

        if (rating && rating !== "all") {
            query += ` AND f.rating = ?`;
            params.push(rating);
        }

        query += ` ORDER BY f.submitted_at DESC`;

        const [feedbackList] = await pool.query(query, params);

        return res.status(200).json({
            success: true,
            total: feedbackList.length,
            feedback: feedbackList
        });
    } catch (error) {
        console.error("GetAllFeedback Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve feedback records."
        });
    }
};

module.exports = {
    submitFeedback,
    getMyFeedback,
    getAllFeedback
};
