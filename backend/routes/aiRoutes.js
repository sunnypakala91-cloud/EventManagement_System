const express = require("express");
const router = express.Router();
const aiController = require("../controllers/aiController");
const { optionalAuth } = require("../middleware/auth");

// =========================================================
// UNIVERSAL AI ASSISTANT ROUTES
// =========================================================

// GET /api/ai/status — capability flags
router.get("/status", aiController.status);

// POST /api/ai/chat — main conversational endpoint
router.post("/chat", optionalAuth, aiController.chat);

// POST /api/ai/generate-image
router.post("/generate-image", aiController.generateImage);

// POST /api/ai/enhance-image
router.post("/enhance-image", aiController.enhanceImage);

// POST /api/ai/text-to-speech
router.post("/text-to-speech", aiController.textToSpeech);

// POST /api/ai/speech-to-text
router.post("/speech-to-text", aiController.speechToText);

// POST /api/ai/generate-video
router.post("/generate-video", aiController.generateVideo);

module.exports = router;