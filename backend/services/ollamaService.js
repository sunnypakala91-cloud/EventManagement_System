const { getOllamaUrl } = require("../config/ollamaConfig");
const { config } = require("../config/aiConfig");

// =========================================================
// OLLAMA SERVICE
// Thin, safe wrapper around the local Ollama API.
//   GET  {base}/api/tags    -> availability + installed models
//   POST {base}/api/chat    -> non-streaming chat completion
//
// Anything "Sunny AI" needs from a local LLM goes through here.
// Never throws for connectivity problems — callers decide how
// to degrade (e.g., fall back to the built-in knowledge engine).
// =========================================================

const BASE_URL = (getOllamaUrl() || "http://localhost:11434").replace(/\/+$/, "");

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

// Returns the model configured for the assistant.
function getModel() {
    return (config.ai.ollamaModel || "qwen2.5:1.5b").trim();
}

// Returns the base URL (without trailing slash).
function getBaseUrl() {
    return BASE_URL;
}

// True when the local Ollama server responds to /api/tags.
async function isAvailable() {
    try {
        const res = await fetchWithTimeout(`${BASE_URL}/api/tags`, { method: "GET" }, 3000);
        return res.ok;
    } catch {
        return false;
    }
}

// Lists installed model names (e.g. ["qwen2.5:1.5b"]).
async function listModels() {
    try {
        const res = await fetchWithTimeout(`${BASE_URL}/api/tags`, { method: "GET" }, 3000);
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data.models) ? data.models.map(m => (m && m.name) || "").filter(Boolean) : [];
    } catch {
        return [];
    }
}

// Non-streaming chat completion. `messages` follows the
// OpenAI-shaped [{ role, content }] format.
async function chat({ messages, timeoutMs = 30000 } = {}) {
    if (!Array.isArray(messages) || !messages.length) {
        throw new Error("OLLAMA_NO_MESSAGES");
    }
    const res = await fetchWithTimeout(`${BASE_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            model: getModel(),
            stream: false,
            messages,
            options: {
                temperature: config.ai.temperature || 0.7,
                num_ctx: 4096
            }
        })
    }, timeoutMs);

    if (!res.ok) throw new Error(`OLLAMA_HTTP_${res.status}`);
    const data = await res.json();
    const content = (data && (data.message && data.message.content)) || "";
    if (!content) throw new Error("OLLAMA_EMPTY_RESPONSE");
    return content.trim();
}

module.exports = {
    getBaseUrl,
    getModel,
    isAvailable,
    listModels,
    chat
};