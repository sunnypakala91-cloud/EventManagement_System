const express = require("express");
const router = express.Router();
const db = require("../db");
const { authenticateToken } = require("../middleware/auth");

// GET /api/reviews/:type/:id
router.get("/:type/:id", async (req, res) => {
    try {
        const { type, id } = req.params;
        const [reviews] = await db.query(
            `SELECT r.*, u.name AS user_name 
             FROM reviews r 
             JOIN users u ON r.user_id = u.id 
             WHERE r.item_type = ? AND r.item_id = ? 
             ORDER BY r.id DESC`,
            [type, id]
        );

        let avgRating = 0;
        if (reviews.length > 0) {
            const sum = reviews.reduce((acc, r) => acc + Number(r.rating), 0);
            avgRating = (sum / reviews.length).toFixed(1);
        }

        res.json({
            success: true,
            count: reviews.length,
            averageRating: avgRating,
            reviews
        });
    } catch (error) {
        console.error("Fetch reviews error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to load reviews",
            error: error.message
        });
    }
});

// POST /api/reviews
router.post("/", authenticateToken, async (req, res) => {
    try {
        const { item_type, item_id, rating, comment } = req.body;
        if (!item_type || !item_id || !rating || !comment || !comment.trim()) {
            return res.status(400).json({
                success: false,
                message: "Rating and non-empty comment are required."
            });
        }

        const numericRating = parseFloat(rating);
        if (isNaN(numericRating) || numericRating < 1 || numericRating > 5) {
            return res.status(400).json({
                success: false,
                message: "Rating must be between 1 and 5."
            });
        }

        const [result] = await db.query(
            "INSERT INTO reviews (user_id, item_type, item_id, rating, comment) VALUES (?, ?, ?, ?, ?)",
            [req.user.id, item_type, item_id, numericRating, comment.trim()]
        );

        res.status(201).json({
            success: true,
            message: "Review submitted successfully!",
            reviewId: result.insertId
        });
    } catch (error) {
        console.error("Create review error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to submit review",
            error: error.message
        });
    }
});

module.exports = router;
