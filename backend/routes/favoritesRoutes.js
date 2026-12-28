const express = require("express");
const router = express.Router();
const db = require("../db");
const { authenticateToken } = require("../middleware/auth");

// GET /api/favorites
router.get("/", authenticateToken, async (req, res) => {
    try {
        const [rows] = await db.query(
            "SELECT * FROM favorites WHERE user_id = ? ORDER BY id DESC",
            [req.user.id]
        );

        res.json({
            success: true,
            favorites: rows
        });
    } catch (error) {
        console.error("Fetch favorites error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to fetch wishlist",
            error: error.message
        });
    }
});

// POST /api/favorites/toggle
router.post("/toggle", authenticateToken, async (req, res) => {
    try {
        const { item_type, item_id } = req.body;
        if (!item_type || !item_id) {
            return res.status(400).json({
                success: false,
                message: "Item type and item ID are required."
            });
        }

        const [existing] = await db.query(
            "SELECT id FROM favorites WHERE user_id = ? AND item_type = ? AND item_id = ?",
            [req.user.id, item_type, item_id]
        );

        if (existing.length > 0) {
            await db.query("DELETE FROM favorites WHERE id = ?", [existing[0].id]);
            return res.json({
                success: true,
                isFavorite: false,
                message: "Removed from favorites"
            });
        } else {
            await db.query(
                "INSERT INTO favorites (user_id, item_type, item_id) VALUES (?, ?, ?)",
                [req.user.id, item_type, item_id]
            );
            return res.json({
                success: true,
                isFavorite: true,
                message: "Added to favorites"
            });
        }
    } catch (error) {
        console.error("Toggle favorite error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to update wishlist",
            error: error.message
        });
    }
});

module.exports = router;
