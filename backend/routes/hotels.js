const express = require("express");
const router = express.Router();

const db = require("../db");

// GET all hotels
router.get("/", async (req, res) => {
    try {
        const [rows] = await db.query(
            "SELECT * FROM hotels ORDER BY id DESC"
        );

        res.json({
            success: true,
            count: rows.length,
            data: rows
        });
    } catch (error) {
        console.error("Error fetching hotels:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to fetch hotels",
            error: error.message
        });
    }
});

// GET one hotel by ID
router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const [rows] = await db.query(
            "SELECT * FROM hotels WHERE id = ?",
            [id]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Hotel not found"
            });
        }

        res.json({
            success: true,
            data: rows[0]
        });
    } catch (error) {
        console.error("Error fetching hotel:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to fetch hotel",
            error: error.message
        });
    }
});

module.exports = router;