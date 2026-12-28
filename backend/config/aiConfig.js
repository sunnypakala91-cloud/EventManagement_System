const path = require("path");
require("dotenv").config({
    path: path.join(__dirname, "..", ".env"),
    override: true
});

// =========================================================
// AI CONFIGURATION
// Central place for all AI provider settings. Every service
// reads availability + provider flags from here, so the app
// degrades gracefully when a provider/key is missing.
//
// PBR VITS AI Assistant provider priority:
//   1. openrouter -> OpenRouter chat completions (primary when
//                    OPENROUTER_API_KEY is configured)
//   2. openai     -> OpenAI chat completions (optional)
//   3. ollama     -> local Ollama LLM (default, no key needed)
//   4. local      -> built-in knowledge engine (works, no key needed)
//
// Web search (for current/external information) uses OpenRouter's
// native server tool ("openrouter:web_search") when configured,
// with a keyless DuckDuckGo fallback.
// =========================================================

const resolve = (key, fallback) => {
    const v = (process.env[key] || "").trim();
    return v ? v : fallback;
};

const bo = (v, fallback = false) => {
    const s = String(v).trim().toLowerCase();
    if (["1", "true", "yes", "on"].includes(s)) return true;
    if (["0", "false", "no", "off", ""].includes(s)) return false;
    return fallback;
};

const AI_CONFIG = {
    // Conversation LLM provider
    ai: {
        provider: resolve("AI_PROVIDER", "ollama"),

        // --- Ollama (local, default) ---
        ollamaUrl: resolve("OLLAMA_URL", resolve("OLLAMA_BASE_URL", "http://localhost:11434")),
        ollamaModel: resolve("OLLAMA_MODEL", "qwen2.5:1.5b"),

        // --- OpenAI (optional; legacy AI_API_* aliases still work) ---
        openaiKey: resolve("OPENAI_API_KEY", resolve("AI_API_KEY", "")),
        openaiModel: resolve("OPENAI_MODEL", resolve("AI_MODEL", "gpt-4o-mini")),
        openaiUrl: resolve("OPENAI_API_URL", resolve("AI_API_URL", "https://api.openai.com/v1")),

        // --- OpenRouter (primary provider; OpenAI-compatible) ---
        // Supports native web search via the "openrouter:web_search" tool.
        openrouterKey: resolve("OPENROUTER_API_KEY", ""),
        openrouterModel: resolve("OPENROUTER_MODEL", "openai/gpt-4o-mini"),
        openrouterUrl: resolve("OPENROUTER_API_URL", "https://openrouter.ai/api/v1"),
        openrouterReferer: resolve("OPENROUTER_HTTP_REFERER", "http://localhost:5000"),
        openrouterTitle: resolve("OPENROUTER_TITLE", "PBR VITS Event Management System"),

        temperature: Number(resolve("AI_TEMPERATURE", "0.7")),
        maxTokens: Number(resolve("AI_MAX_TOKENS", "800")),
        timeoutMs: Number(resolve("AI_TIMEOUT_MS", "30000")),

        get openaiConfigured() {
            return this.openaiKey.length > 0;
        },
        get openrouterConfigured() {
            return this.openrouterKey.length > 0;
        },
        // Resolves which conversational engine to try first.
        // OpenRouter is preferred whenever a key is present (unless the
        // operator explicitly pins a different provider).
        get resolvedProvider() {
            const p = (this.provider || "").toLowerCase();
            if (p === "local") return "local";
            if (p === "openrouter") return this.openrouterConfigured ? "openrouter" : "ollama";
            if (p === "openai") return this.openaiConfigured ? "openai" : "ollama";
            if (p === "auto") return this.openrouterConfigured ? "openrouter" : (this.openaiConfigured ? "openai" : "ollama");
            // default ("ollama"): use OpenRouter automatically if configured,
            // otherwise fall back to the local Ollama engine.
            if (this.openrouterConfigured) return "openrouter";
            return "ollama";
        }
    },

    // Web search used when a question needs current / live information.
    // Never fabricates live data.
    webSearch: {
        provider: resolve("WEB_SEARCH_PROVIDER", ""),
        apiKey: resolve("WEB_SEARCH_API_KEY", ""),
        apiUrl: resolve("WEB_SEARCH_API_URL", ""),
        engineId: resolve("WEB_SEARCH_ENGINE_ID", ""),
        // Auto-resolves the best available live-search engine:
        //   1. explicit WEB_SEARCH_PROVIDER
        //   2. OpenRouter native web search (OPENROUTER_API_KEY)
        //   3. keyless DuckDuckGo Instant Answer (always available fallback)
        get resolvedProvider() {
            const p = (this.provider || "").toLowerCase();
            if (p) return p;
            if (AI_CONFIG.ai.openrouterConfigured) return "openrouter";
            return "duckduckgo";
        },
        get configured() {
            const p = this.resolvedProvider;
            if (p === "duckduckgo") return true; // keyless
            if (p === "openrouter") return AI_CONFIG.ai.openrouterConfigured;
            if (p === "custom") return Boolean(this.apiUrl);
            return false;
        }
    },

    // Image generation provider
    // Empty IMAGE_PROVIDER = not configured (a clear message is returned).
    // IMAGE_PROVIDER=pollinations uses the free keyless hosted provider.
    // IMAGE_PROVIDER=openai / custom needs IMAGE_API_KEY (+ IMAGE_API_URL).
    image: {
        provider: resolve("IMAGE_PROVIDER", ""),
        apiKey: resolve("IMAGE_API_KEY", ""),
        apiUrl: resolve("IMAGE_API_URL", ""),
        model: resolve("IMAGE_MODEL", ""),
        size: resolve("IMAGE_SIZE", "1024x1024"),
        get configured() {
            const p = (this.provider || "").toLowerCase();
            if (p === "pollinations") return true; // keyless
            if (p && this.apiKey) return true;
            return false;
        },
        get enabled() {
            return this.configured;
        }
    },

    // Image enhancement / editing provider
    enhance: {
        provider: resolve("ENHANCE_PROVIDER", "server"),
        apiKey: resolve("ENHANCE_API_KEY", ""),
        apiUrl: resolve("ENHANCE_API_URL", ""),
        get enabled() {
            return bo(process.env.ENHANCE_API_KEY) || this.apiKey.length > 0;
        }
    },

    // Text to speech
    tts: {
        provider: resolve("TTS_PROVIDER", "browser"),
        apiKey: resolve("TTS_API_KEY", ""),
        apiUrl: resolve("TTS_API_URL", ""),
        voice: resolve("TTS_VOICE", "default"),
        get enabled() {
            return bo(process.env.TTS_API_KEY) || this.apiKey.length > 0;
        }
    },

    // Speech to text
    stt: {
        provider: resolve("STT_PROVIDER", "browser"),
        apiKey: resolve("STT_API_KEY", ""),
        apiUrl: resolve("STT_API_URL", ""),
        get enabled() {
            return bo(process.env.STT_API_KEY) || this.apiKey.length > 0;
        }
    },

    // Video generation (architecture ready).
    // Default is empty (""), so video generation returns a clear
    // "not configured" message instead of pretending to work.
    // Set VIDEO_PROVIDER=concept for a script/storyboard package,
    // or a real provider name + VIDEO_API_URL for actual generation.
    video: {
        provider: resolve("VIDEO_PROVIDER", ""),
        apiKey: resolve("VIDEO_API_KEY", ""),
        apiUrl: resolve("VIDEO_API_URL", ""),
        pollAttempts: Number(resolve("VIDEO_POLL_ATTEMPTS", "30")),
        pollIntervalMs: Number(resolve("VIDEO_POLL_INTERVAL_MS", "4000")),
        get configured() {
            const p = (this.provider || "").toLowerCase();
            if (p === "concept") return true;
            if (p && this.apiUrl) return true;
            return false;
        },
        get enabled() {
            return this.configured;
        }
    },

    // Runtime behaviour
    session: {
        maxHistory: Number(resolve("SESSION_MAX_HISTORY", "12")),
        memoryTtlMinutes: Number(resolve("SESSION_MEMORY_TTL", "30")),
        maxUploadBytes: Number(resolve("MAX_UPLOAD_BYTES", "5242880")) // 5 MB
    }
};

// Status summary used by GET /api/ai/status (diagnostic endpoint)
function getAIStatus() {
    const ai = AI_CONFIG.ai;
    const ws = AI_CONFIG.webSearch;
    return {
        aiEnabled: true, // local engine / Ollama always present
        aiProvider: ai.resolvedProvider,
        aiConfiguredProvider: ai.provider,
        aiModel: ai.resolvedProvider === "openrouter"
            ? ai.openrouterModel
            : (ai.resolvedProvider === "openai" ? ai.openaiModel : ai.ollamaModel),
        openaiConfigured: ai.openaiConfigured,
        openrouterConfigured: ai.openrouterConfigured,
        ollamaModel: ai.ollamaModel,
        ollamaUrl: ai.ollamaUrl,
        webSearchConfigured: ws.configured,
        webSearchProvider: ws.configured ? ws.resolvedProvider : null,
        webSearchNative: ["openrouter", "openai"].includes(ws.resolvedProvider),
        imageEnabled: AI_CONFIG.image.enabled || AI_CONFIG.image.provider === "pollinations",
        imageProvider: AI_CONFIG.image.provider,
        enhanceEnabled: AI_CONFIG.enhance.enabled || AI_CONFIG.enhance.provider === "server",
        enhanceProvider: AI_CONFIG.enhance.provider,
        ttsEnabled: AI_CONFIG.tts.enabled,
        ttsProvider: AI_CONFIG.tts.provider,
        sttEnabled: AI_CONFIG.stt.enabled,
        sttProvider: AI_CONFIG.stt.provider,
        videoEnabled: AI_CONFIG.video.enabled,
        videoProvider: AI_CONFIG.video.provider
    };
}

module.exports = {
    config: AI_CONFIG,
    getAIStatus
};