const express = require("express");
const router = express.Router();
const videoService = require("../services/videoService");

// =========================================================
// VIDEO GENERATION API
// POST /api/video/generate   body: { prompt, duration? }
// Returns either a real video URL (type: "video") or a
// clearly-labelled concept package (type: "video_concept") when
// VIDEO_PROVIDER=concept.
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
    MALFORMED_RESPONSE: 502,
    JOB_TIMEOUT: 504
};

router.get("/", (req, res) => {
    res.json({
        success: true,
        message: "Video generation API",
        endpoints: ["POST /api/video/generate"]
    });
});

router.post("/generate", async (req, res) => {
    try {
        const { prompt, duration } = req.body || {};

        if (!prompt || !String(prompt).trim()) {
            return res.status(400).json({
                success: false,
                code: "EMPTY_PROMPT",
                type: "error",
                message: "Please provide a video prompt."
            });
        }

        const result = await videoService.generateVideo({ prompt, duration });

        if (!result.ok) {
            return res.status(CODE_STATUS[result.code] || 422).json({
                success: false,
                code: result.code || "VIDEO_ERROR",
                type: "error",
                message: result.message
            });
        }

        const base = {
            success: true,
            provider: result.provider || null,
            message: result.message || null,
            markdown: result.markdown || null,
            prompt: result.prompt || String(prompt).trim(),
            timestamp: new Date().toISOString()
        };

        if (result.type === "video_concept") {
            return res.json({
                ...base,
                type: "video_concept",
                title: result.title,
                script: result.script,
                storyboard: result.storyboard,
                package: result.package || null
            });
        }

        return res.json({
            ...base,
            type: "video",
            videoUrl: result.videoUrl
        });
    } catch (err) {
        console.error("Video route error:", err.message);
        return res.status(500).json({
            success: false,
            code: "SERVER_ERROR",
            type: "error",
            message: "An unexpected error occurred while generating the video. Please try again."
        });
    }
});

module.exports = router;