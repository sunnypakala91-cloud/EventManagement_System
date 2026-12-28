const express = require("express");
const router = express.Router();
const db = require("../db");
const { authenticateToken, optionalAuth } = require("../middleware/auth");
const { handleOllamaUrl } = require("../config/ollamaConfig");

const OLLAMA_BASE_URL = (handleOllamaUrl() || process.env.OLLAMA_BASE_URL || "http://localhost:11434").replace(/\/$/, "");
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:1.5b";

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(url, { ...options, signal: controller.signal });
        clearTimeout(id);
        return response;
    } catch (err) {
        clearTimeout(id);
        throw err;
    }
}

// Generate structured itinerary
router.post("/generate", async (req, res) => {
    try {
        const {
            destination,
            startDate,
            endDate,
            budget,
            travelers = 1,
            travelStyle = "Family"
        } = req.body;

        if (!destination) {
            return res.status(400).json({
                success: false,
                message: "Destination is required to generate an itinerary."
            });
        }

        // Calculate days
        let days = 3;
        if (startDate && endDate) {
            const start = new Date(startDate);
            const end = new Date(endDate);
            const diffDays = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;
            if (diffDays > 0 && diffDays <= 14) days = diffDays;
        }

        let itineraryPlan = null;
        let generatedBy = "Structured Tourism Engine";

        // Try Ollama if running
        try {
            const check = await fetchWithTimeout(`${OLLAMA_BASE_URL}/api/tags`, {}, 2000);
            if (check.ok) {
                const prompt = `Generate a detailed ${days}-day travel itinerary for ${destination}, India.
Travel Style: ${travelStyle}
Travelers: ${travelers}
Budget: ₹${budget || "Flexible"}

Format your response as a JSON array where each object has:
{
  "day": 1,
  "title": "Day title",
  "morning": "Morning activity & places to see",
  "afternoon": "Afternoon exploration & lunch ideas",
  "evening": "Evening activities, sunset spots & dinner",
  "foodTips": "Famous local dishes to try",
  "travelTip": "Useful travel or packing tip"
}
Output ONLY valid JSON without markdown wrapping.`;

                const ollamaRes = await fetchWithTimeout(`${OLLAMA_BASE_URL}/api/generate`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        model: OLLAMA_MODEL,
                        prompt,
                        stream: false,
                        format: "json"
                    })
                }, 25000);

                if (ollamaRes.ok) {
                    const data = await ollamaRes.json();
                    try {
                        itineraryPlan = JSON.parse(data.response);
                        generatedBy = "Ollama Local AI (" + OLLAMA_MODEL + ")";
                    } catch (e) {
                        // JSON parse fallback
                    }
                }
            }
        } catch (ollamaErr) {
            // Ollama offline, fallback gracefully
        }

        // Fallback intelligent generator
        if (!itineraryPlan || !Array.isArray(itineraryPlan)) {
            itineraryPlan = [];
            const destLower = destination.toLowerCase();
            const sampleAttractions = destLower.includes("goa")
                ? ["Baga Beach & Watersports", "Fort Aguada & Lighthouse", "Old Goa Churches", "Anjuna Flea Market", "Dudhsagar Falls"]
                : destLower.includes("ooty")
                ? ["Ooty Lake & Boating", "Botanical Gardens", "Doddabetta Peak", "Nilgiri Toy Train", "Tea Factory & Museum"]
                : destLower.includes("tirupati")
                ? ["Sri Venkateswara Swamy Temple", "Silathoranam Rock Formation", "Kapila Theertham Falls", "Sri Padmavathi Ammavari Temple", "Chandragiri Fort"]
                : [`Iconic Landmarks of ${destination}`, `Scenic Viewpoints in ${destination}`, `Cultural Heritage Center`, `Local Artisan Bazaar`, `Nature Park`];

            for (let d = 1; d <= days; d++) {
                const att1 = sampleAttractions[(d * 2 - 2) % sampleAttractions.length];
                const att2 = sampleAttractions[(d * 2 - 1) % sampleAttractions.length];

                itineraryPlan.push({
                    day: d,
                    title: `Day ${d}: Exploring ${att1}`,
                    morning: `Breakfast at hotel followed by a morning visit to ${att1}. Enjoy panoramic sights and photography during golden hours.`,
                    afternoon: `Experience local cuisine and head over to ${att2}. Explore interactive exhibits or relaxing walkways.`,
                    evening: `Sunset viewpoint, evening stroll through the town square, followed by dinner at a highly-rated local restaurant.`,
                    foodTips: `Sample regional delicacies, freshly brewed beverages, and popular street snacks.`,
                    travelTip: `Carry comfortable walking shoes, bottled water, and a lightweight backpack.`
                });
            }
        }

        res.json({
            success: true,
            destination,
            days,
            travelStyle,
            budget: budget || null,
            travelers,
            generatedBy,
            itinerary: itineraryPlan
        });

    } catch (error) {
        console.error("Itinerary generation error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to generate itinerary",
            error: error.message
        });
    }
});

// POST /api/itinerary/save
router.post("/save", authenticateToken, async (req, res) => {
    try {
        const {
            destination,
            startDate,
            endDate,
            budget,
            travelers,
            travelStyle,
            itinerary
        } = req.body;

        if (!destination || !itinerary) {
            return res.status(400).json({
                success: false,
                message: "Destination and itinerary data are required."
            });
        }

        const [result] = await db.query(
            `INSERT INTO itineraries (user_id, destination, start_date, end_date, budget, travelers, travel_style, itinerary_data)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                req.user.id,
                destination,
                startDate || null,
                endDate || null,
                budget || null,
                travelers || 1,
                travelStyle || "General",
                JSON.stringify(itinerary)
            ]
        );

        res.status(201).json({
            success: true,
            message: "Itinerary saved successfully!",
            id: result.insertId
        });
    } catch (error) {
        console.error("Save itinerary error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to save itinerary",
            error: error.message
        });
    }
});

// GET /api/itinerary/my
router.get("/my", authenticateToken, async (req, res) => {
    try {
        const [rows] = await db.query(
            "SELECT * FROM itineraries WHERE user_id = ? ORDER BY id DESC",
            [req.user.id]
        );

        res.json({
            success: true,
            itineraries: rows
        });
    } catch (error) {
        console.error("Fetch itineraries error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to load saved itineraries",
            error: error.message
        });
    }
});

module.exports = router;
