// AI CHATBOT INTEGRATION
// The controller now delegates to the project-aware Event chatbot
// service while preserving the exact legacy response shape
// ({ success, reply, suggestions, action, data }) so the existing
// frontend contract is never broken.
const chatbotService = require("../services/eventChatbotService");

// =========================================================
// CHATBOT CONTROLLER
// Keeps the legacy /api/chatbot/message + /quick-prompts
// endpoints compatible while delegating to the new service.
// =========================================================

const DEFAULT_PROMPTS = chatbotService.QUICK_PROMPTS || [
    "Show upcoming events",
    "How do I register?",
    "What events are available?",
    "Latest announcements",
    "My registrations",
    "How does this website work?"
];

// POST /api/chatbot/message  (backwards compatible)
async function message(req, res) {
    try {
        const { message, history, sessionId } = req.body;

        if (!message || !String(message).trim()) {
            return res.status(400).json({ success: false, message: "Message is required" });
        }

        const result = await chatbotService.processMessage({
            message,
            history: Array.isArray(history) ? history : [],
            sessionId: sessionId || req.headers["x-session-id"] || null,
            user: req.user || null
        });

        return res.json({
            success: true,
            reply: result.reply,
            answer: result.reply,
            suggestions: result.suggestions || [],
            action: result.action || "CHAT",
            source: result.source || "event_system",
            sources: Array.isArray(result.sources) ? result.sources : [],
            data: result.data || null
        });
    } catch (err) {
        console.error("Chatbot message error:", err);
        return res.status(500).json({
            success: false,
            message: "The assistant is temporarily unavailable. Please try again."
        });
    }
}

// GET /api/chatbot/quick-prompts
async function quickPrompts(req, res) {
    res.json({ success: true, prompts: DEFAULT_PROMPTS });
}

module.exports = {
    message,
    quickPrompts
};