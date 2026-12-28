const express = require("express");
const router = express.Router();
const imageService = require("../services/imageService");

// =========================================================
// IMAGE GENERATION API
// POST /api/image/generate   body: { prompt, width?, height?, seed? }
// =========================================================

const CODE_STATUS = {
    EMPTY_PROMPT: 400,
    PROMPT_TOO_LONG: 400,
    PROVIDER_NOT_CONFIGURED: 503,
    INVALID_API_KEY: 502,
    RATE_LIMIT: 429,
    PROVIDER_ERROR: 422,
    PROVIDER_REQUEST_ERROR: 422,
    PROVIDER_UNAVAILABLE: 503,
    NETWORK_ERROR: 502,
    NETWORK_TIMEOUT: 504,
    SAFETY_REJECTION: 422,
    MALFORMED_RESPONSE: 502
};

router.get("/", (req, res) => {
    res.json({
        success: true,
        message: "Image generation API",
        endpoints: ["POST /api/image/generate"]
    });
});

router.post("/generate", async (req, res) => {
    try {
        const { prompt, width, height, seed } = req.body || {};

        if (!prompt || !String(prompt).trim()) {
            return res.status(400).json({
                success: false,
                code: "EMPTY_PROMPT",
                type: "error",
                message: "Please provide an image prompt."
            });
        }

        const result = await imageService.generateImage({ prompt, width, height, seed });

        if (!result.ok) {
            return res.status(CODE_STATUS[result.code] || 422).json({
                success: false,
                code: result.code || "IMAGE_ERROR",
                type: "error",
                message: result.message
            });
        }

        return res.json({
            success: true,
            type: "image",
            imageUrl: result.imageUrl,
            prompt: result.prompt || String(prompt).trim(),
            provider: result.provider || null,
            aspect: result.aspect || null,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        console.error("Image route error:", err.message);
        return res.status(500).json({
            success: false,
            code: "SERVER_ERROR",
            type: "error",
            message: "An unexpected error occurred while generating the image. Please try again."
        });
    }
});

module.exports = router;