const express = require("express");
const router = express.Router();
const db = require("../db");

// GET /api/search?q=query
router.get("/", async (req, res) => {
    try {
        const query = (req.query.q || "").trim();
        if (!query) {
            return res.json({
                success: true,
                query: "",
                results: {
                    destinations: [],
                    hotels: [],
                    packages: []
                },
                total: 0
            });
        }

        const pattern = `%${query}%`;

        // 1. Search destinations
        const [destinations] = await db.query(
            "SELECT id, name, state, country, description, image_url FROM destinations WHERE name LIKE ? OR state LIKE ? OR description LIKE ? LIMIT 8",
            [pattern, pattern, pattern]
        );

        // 2. Search hotels
        const [hotels] = await db.query(
            "SELECT id, name, location, price_per_night, rating, description, image_url FROM hotels WHERE name LIKE ? OR location LIKE ? OR description LIKE ? LIMIT 8",
            [pattern, pattern, pattern]
        );

        // 3. Search packages
        const [packages] = await db.query(
            "SELECT id, name, destination, duration, price, description, image_url FROM packages WHERE name LIKE ? OR destination LIKE ? OR description LIKE ? LIMIT 8",
            [pattern, pattern, pattern]
        );

        const total = destinations.length + hotels.length + packages.length;

        res.json({
            success: true,
            query,
            total,
            results: {
                destinations,
                hotels,
                packages
            }
        });
    } catch (error) {
        console.error("Global search error:", error.message);
        res.status(500).json({
            success: false,
            message: "Search query failed",
            error: error.message
        });
    }
});

module.exports = router;
