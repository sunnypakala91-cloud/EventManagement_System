const { config } = require("../config/aiConfig");

// =========================================================
// SPEECH SERVICE
// Text-to-Speech and Speech-to-Text coordination.
// Default strategy uses the browser Web Speech API (no keys
// required). Optional remote TTS/STT providers are supported
// through environment configuration.
// =========================================================

async function textToSpeech({ text, voice }) {
    const clean = String(text || "").trim();
    if (!clean) {
        return { ok: false, code: "EMPTY_TEXT", message: "Nothing to speak." };
    }

    const provider = (config.tts.provider || "browser").toLowerCase();

    if (provider === "browser" || !config.tts.enabled) {
        return {
            ok: true,
            method: "browser",
            message: "Use the browser's built-in speech synthesis to read the response aloud. A voice picker is available in the chatbot settings.",
            voice
        };
    }

    if (provider === "openai" && config.tts.apiKey) {
        try {
            const body = {
                model: "tts-1",
                input: clean.slice(0, 4096),
                voice: voice || "alloy"
            };
            const resp = await fetchWithTimeout(`${config.tts.apiUrl || "https://api.openai.com/v1"}/audio/speech`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${config.tts.apiKey}`
                },
                body: JSON.stringify(body)
            });
            if (!resp.ok) {
                return { ok: false, code: "PROVIDER_ERROR", message: "The speech service is temporarily unavailable." };
            }
            const buffer = Buffer.from(await resp.arrayBuffer());
            return {
                ok: true,
                method: "audio",
                dataUrl: `data:audio/mpeg;base64,${buffer.toString("base64")}`,
                mime: "audio/mpeg"
            };
        } catch (err) {
            console.error("OpenAI TTS error:", err.message);
            return { ok: false, code: "PROVIDER_ERROR", message: "The speech service could not be reached. Please try again later." };
        }
    }

    // Unknown / unconfigured remote provider
    return {
        ok: true,
        method: "browser",
        message: "I'll read the response aloud using your browser's built-in voice.",
        voice
    };
}

async function speechToText({ audioDataUrl, language }) {
    if (!audioDataUrl) {
        return { ok: false, code: "NO_AUDIO", message: "No audio received." };
    }

    const provider = (config.stt.provider || "browser").toLowerCase();

    if (provider === "browser" || !config.stt.enabled) {
        return {
            ok: true,
            method: "browser",
            message: "Record your speech in the browser. It will be converted to text using the Web Speech API.",
            language: language || "en-US"
        };
    }

    return { ok: false, code: "SERVICE_UNAVAILABLE", message: "Live speech-to-text isn't available right now. Try the browser microphone button instead." };
}

function getSpeechStatus() {
    return {
        tts: {
            provider: config.tts.provider,
            enabled: config.tts.enabled,
            defaultMethod: config.tts.enabled ? "remote" : "browser"
        },
        stt: {
            provider: config.stt.provider,
            enabled: config.stt.enabled,
            defaultMethod: config.stt.enabled ? "remote" : "browser"
        }
    };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 25000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

module.exports = {
    textToSpeech,
    speechToText,
    getSpeechStatus
};