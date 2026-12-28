const { config } = require("../config/aiConfig");

// =========================================================
// OPENAI SERVICE
// Optional external conversational provider for Sunny AI.
// Only used when OPENAI_API_KEY is configured AND the
// provider is explicitly enabled (AI_PROVIDER=openai).
//
// The API key is read server-side only and is NEVER exposed
// to the frontend.
// =========================================================

async function fetchWithTimeout(url, options = {}, timeoutMs = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

function isConfigured() {
    return Boolean(config.ai.openaiKey);
}

// OpenAI-compatible chat completion. `messages` is the standard
// [{ role, content }] array.
async function chat({ messages, timeoutMs = config.ai.timeoutMs } = {}) {
    if (!config.ai.openaiKey) throw new Error("OPENAI_NOT_CONFIGURED");
    if (!Array.isArray(messages) || !messages.length) throw new Error("OPENAI_NO_MESSAGES");

    const base = (config.ai.openaiUrl || "https://api.openai.com/v1").replace(/\/$/, "");
    const endpoint = `${base}/chat/completions`;

    const res = await fetchWithTimeout(endpoint, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.ai.openaiKey}`
        },
        body: JSON.stringify({
            model: config.ai.openaiModel,
            temperature: config.ai.temperature,
            max_tokens: config.ai.maxTokens,
            messages
        })
    }, timeoutMs);

    if (res.status === 401 || res.status === 403) throw new Error("OPENAI_INVALID_KEY");
    if (res.status === 429) throw new Error("OPENAI_RATE_LIMITED");
    if (!res.ok) throw new Error(`OPENAI_HTTP_${res.status}`);

    const data = await res.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!content) throw new Error("OPENAI_EMPTY_RESPONSE");
    return content.trim();
}

module.exports = {
    isConfigured,
    chat
};