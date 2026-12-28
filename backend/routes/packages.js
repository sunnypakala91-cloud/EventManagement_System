const express = require("express");
const router = express.Router();

const db = require("../db");

// GET all tour packages
router.get("/", async (req, res) => {
    try {
        const [rows] = await db.query(
            "SELECT * FROM packages ORDER BY id DESC"
        );

        res.json({
            success: true,
            count: rows.length,
            data: rows
        });
    } catch (error) {
        console.error("Error fetching packages:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to fetch packages",
            error: error.message
        });
    }
});

// GET single package by ID
router.get("/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const [rows] = await db.query(
            "SELECT * FROM packages WHERE id = ?",
            [id]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Package not found"
            });
        }

        res.json({
            success: true,
            data: rows[0]
        });
    } catch (error) {
        console.error("Error fetching package:", error.message);

        res.status(500).json({
            success: false,
            message: "Failed to fetch package",
            error: error.message
        });
    }
});

module.exports = router;