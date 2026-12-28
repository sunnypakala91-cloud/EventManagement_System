const { pool } = require("../db");

/**
 * Get all announcements (newest first)
 */
const getAnnouncements = async (req, res) => {
    try {
        const [announcements] = await pool.query(
            `SELECT announcement_id, title, description, created_at,
                    DATE_FORMAT(created_at, '%d %b %Y, %h:%i %p') AS formatted_date
             FROM announcements
             ORDER BY created_at DESC`
        );

        return res.status(200).json({
            success: true,
            total: announcements.length,
            announcements
        });
    } catch (error) {
        console.error("GetAnnouncements Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch announcements."
        });
    }
};

/**
 * Admin: Create announcement
 */
const createAnnouncement = async (req, res) => {
    try {
        const { title, description } = req.body;

        if (!title || !description) {
            return res.status(400).json({
                success: false,
                message: "Title and description are required."
            });
        }

        const [result] = await pool.query(
            "INSERT INTO announcements (title, description) VALUES (?, ?)",
            [title.trim(), description.trim()]
        );

        return res.status(201).json({
            success: true,
            message: "Announcement posted successfully.",
            announcementId: result.insertId
        });
    } catch (error) {
        console.error("CreateAnnouncement Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to post announcement."
        });
    }
};

/**
 * Admin: Update announcement
 */
const updateAnnouncement = async (req, res) => {
    try {
        const { id } = req.params;
        const { title, description } = req.body;

        if (!title || !description) {
            return res.status(400).json({
                success: false,
                message: "Title and description are required."
            });
        }

        const [result] = await pool.query(
            "UPDATE announcements SET title = ?, description = ? WHERE announcement_id = ?",
            [title.trim(), description.trim(), id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Announcement not found."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Announcement updated successfully."
        });
    } catch (error) {
        console.error("UpdateAnnouncement Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to update announcement."
        });
    }
};

/**
 * Admin: Delete announcement
 */
const deleteAnnouncement = async (req, res) => {
    try {
        const { id } = req.params;

        const [result] = await pool.query(
            "DELETE FROM announcements WHERE announcement_id = ?",
            [id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Announcement not found."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Announcement deleted successfully."
        });
    } catch (error) {
        console.error("DeleteAnnouncement Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to delete announcement."
        });
    }
};

module.exports = {
    getAnnouncements,
    createAnnouncement,
    updateAnnouncement,
    deleteAnnouncement
};
