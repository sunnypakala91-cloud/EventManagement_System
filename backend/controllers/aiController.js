const chatbotService = require("../services/chatbotService");
const imageService = require("../services/imageService");
const speechService = require("../services/speechService");
const videoService = require("../services/videoService");
const aiService = require("../services/aiService");
const { getAIStatus } = require("../config/aiConfig");

// =========================================================
// AI CONTROLLER — orchestrates the universal assistant APIs
// =========================================================

// POST /api/ai/chat
async function chat(req, res) {
    try {
        const { message, history, conversation, sessionId } = req.body;

        if (!message || !String(message).trim()) {
            return res.status(400).json({ success: false, message: "Message is required" });
        }

        const chatHistory = Array.isArray(history) ? history : Array.isArray(conversation) ? conversation : [];

        const result = await chatbotService.processMessage({
            message,
            history: chatHistory,
            sessionId: sessionId || req.headers["x-session-id"] || null,
            user: req.user || null
        });

        return res.json({
            success: true,
            action: result.action || "CHAT",
            reply: result.reply || "I wasn't able to generate a response. Please try again.",
            suggestions: Array.isArray(result.suggestions) ? result.suggestions : [],
            data: result.data || null,
            prompt: result.prompt || null,
            sessionId: result.sessionId || sessionId || null
        });
    } catch (err) {
        console.error("AI chat error:", err);
        return res.status(500).json({
            success: false,
            message: "The assistant is temporarily unavailable. Please try again."
        });
    }
}

// POST /api/ai/generate-image
async function generateImage(req, res) {
    try {
        const { prompt, width, height, seed } = req.body || {};
        const result = await imageService.generateImage({ prompt, width, height, seed });

        if (!result.ok) {
            return res.status(422).json({
                success: false,
                message: result.message,
                code: result.code || "IMAGE_ERROR",
                type: "error"
            });
        }

        return res.json({
            success: true,
            type: "image",
            imageUrl: result.imageUrl,
            prompt: result.prompt || String(prompt || "").trim(),
            provider: result.provider,
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        console.error("Image generation controller error:", err);
        return res.status(500).json({
            success: false,
            message: "The image generation service is temporarily unavailable. Please try again later.",
            code: "SERVER_ERROR",
            type: "error"
        });
    }
}

// POST /api/ai/enhance-image
async function enhanceImage(req, res) {
    try {
        const { image, operation, format } = req.body || {};
        const result = await imageService.enhanceImage({ dataUrl: image, operation, format });

        if (!result.ok) {
            return res.status(422).json({ success: false, message: result.message, code: result.code || "ENHANCE_ERROR" });
        }

        return res.json({
            success: true,
            image: result.dataUrl,
            mime: result.mime,
            operation: result.operation,
            originalSize: result.originalSize,
            resultSize: result.resultSize
        });
    } catch (err) {
        console.error("Image enhance controller error:", err);
        return res.status(500).json({
            success: false,
            message: "Image enhancement is temporarily unavailable. Please try again later."
        });
    }
}

// POST /api/ai/text-to-speech
async function textToSpeech(req, res) {
    try {
        const { text, voice } = req.body || {};
        const result = await speechService.textToSpeech({ text, voice });

        if (!result.ok) {
            return res.status(422).json({ success: false, message: result.message });
        }

        return res.json({
            success: true,
            method: result.method,
            audio: result.dataUrl || null,
            mime: result.mime || null
        });
    } catch (err) {
        console.error("TTS controller error:", err);
        return res.status(500).json({ success: false, message: "Speech service is temporarily unavailable." });
    }
}

// POST /api/ai/speech-to-text
async function speechToText(req, res) {
    try {
        const { audio, language } = req.body || {};
        const result = await speechService.speechToText({ audioDataUrl: audio, language });

        if (!result.ok) {
            return res.status(422).json({ success: false, message: result.message });
        }

        return res.json({
            success: true,
            method: result.method,
            text: result.text || null,
            message: result.message
        });
    } catch (err) {
        console.error("STT controller error:", err);
        return res.status(500).json({ success: false, message: "Speech service is temporarily unavailable." });
    }
}

// POST /api/ai/generate-video
async function generateVideo(req, res) {
    try {
        const { prompt, duration } = req.body || {};
        const result = await videoService.generateVideo({ prompt, duration });

        if (!result.ok) {
            return res.status(422).json({
                success: false,
                code: result.code || "VIDEO_ERROR",
                message: result.message,
                type: "error"
            });
        }

        const base = {
            success: true,
            provider: result.provider || "concept",
            prompt: result.prompt || String(prompt || "").trim(),
            message: result.message || null,
            markdown: result.markdown || null,
            timestamp: new Date().toISOString()
        };

        if (result.type === "video_concept") {
            return res.json({
                ...base,
                type: "video_concept",
                title: result.title,
                script: result.script,
                storyboard: result.storyboard,
                project: result.package || null,
                videoUrl: null
            });
        }

        return res.json({
            ...base,
            type: "video",
            videoUrl: result.videoUrl || null,
            project: null
        });
    } catch (err) {
        console.error("Video controller error:", err);
        return res.status(500).json({
            success: false,
            message: "Video service is temporarily unavailable.",
            code: "SERVER_ERROR",
            type: "error"
        });
    }
}

// GET /api/ai/status
async function status(req, res) {
    const status = getAIStatus();
    let ollamaRunning = false;
    let installedModels = [];
    try {
        ollamaRunning = await aiService.isOllamaAvailable();
        installedModels = await aiService.listOllamaModels();
    } catch (e) {
        console.warn("Ollama status check failed:", e.message);
    }
    status.ollamaRunning = ollamaRunning;
    status.ollamaInstalledModels = installedModels;
    if (status.aiProvider === "ollama" && !ollamaRunning) {
        status.aiEnabled = false; // provider is Ollama but it's offline
        status.aiStatusHint = "Ollama is offline — the built-in knowledge engine will answer instead.";
    }
    res.json({ success: true, status });
}

module.exports = {
    chat,
    generateImage,
    enhanceImage,
    textToSpeech,
    speechToText,
    generateVideo,
    status
};