const express = require("express");
const router = express.Router();

const db = require("../db");

// GET all destinations
router.get("/", async (req, res) => {
    try {
        const [rows] = await db.query(
            "SELECT * FROM destinations ORDER BY id DESC"
        );

        res.json({
            success: true,
            count: rows.length,
            data: rows
        });
    } catch (error) {
        console.error("Error fetching destinations:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to fetch destinations",
            error: error.message
        });
    }
});

// GET one destination by ID
router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const [rows] = await db.query(
            "SELECT * FROM destinations WHERE id = ?",
            [id]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Destination not found"
            });
        }

        const [places] = await db.query(
            "SELECT * FROM places WHERE destination_id = ?",
            [id]
        );

        const destinationData = {
            ...rows[0],
            places: places || []
        };

        res.json({
            success: true,
            data: destinationData
        });
    } catch (error) {
        console.error("Error fetching destination:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to fetch destination",
            error: error.message
        });
    }
});

module.exports = router;