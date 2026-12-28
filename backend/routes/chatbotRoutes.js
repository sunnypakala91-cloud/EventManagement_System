// =========================================================
// AI CHATBOT INTEGRATION
// CHATBOT ROUTES
// Project-aware event assistant endpoints. Reuses the existing
// response contract: { success, reply, suggestions, action, data }.
//
//   POST /api/chatbot          (alias)
//   POST /api/chatbot/message  (primary, backwards compatible)
//   GET  /api/chatbot/quick-prompts
//   GET  /api/chatbot/status
// =========================================================

const express = require("express");
const router = express.Router();
const chatbotController = require("../controllers/chatbotController");
const { optionalToken } = require("../middleware/auth");
const { getAIStatus } = require("../config/aiConfig");

// POST /api/chatbot and POST /api/chatbot/message
router.post("/", optionalToken, chatbotController.message);
router.post("/message", optionalToken, chatbotController.message);

// GET /api/chatbot/quick-prompts
router.get("/quick-prompts", chatbotController.quickPrompts);

// GET /api/chatbot/status
router.get("/status", (req, res) => {
    try {
        const status = getAIStatus();
        res.json({
            success: true,
            assistant: "PBR VITS AI Assistant",
            project: "PBR VITS College Event Management System",
            aiProvider: status.aiProvider,
            aiModel: status.aiModel,
            ollamaRunning: status.aiProvider === "ollama",
            mode: status.aiProvider === "local" ? "Local Knowledge Engine" : `${status.aiProvider} AI`
        });
    } catch (err) {
        res.json({ success: true, assistant: "PBR VITS AI Assistant", aiProvider: "local" });
    }
});

module.exports = router;
