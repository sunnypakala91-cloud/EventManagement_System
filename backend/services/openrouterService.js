const OpenAI = require("openai");
const { config } = require("../config/aiConfig");

// =========================================================
// OPENROUTER SERVICE
// Primary AI provider for the PBR VITS AI Assistant.
//
// Uses the official `openai` client pointed at the
// OpenAI-compatible OpenRouter endpoint:
//     https://openrouter.ai/api/v1
//
// Native live web search is enabled with the OpenRouter
// server tool:
//     { "type": "openrouter:web_search" }
//
// The API key is read server-side only (backend/.env) and is
// NEVER exposed to frontend JavaScript.
// =========================================================

let client = null;

function isConfigured() {
    return Boolean(String(config.ai.openrouterKey || "").trim());
}

function getClient() {
    if (!isConfigured()) throw new Error("OPENROUTER_NOT_CONFIGURED");
    if (!client) {
        const apiKey = String(config.ai.openrouterKey || "").trim();
        if (!apiKey) throw new Error("OPENROUTER_NOT_CONFIGURED");
        client = new OpenAI({
            apiKey,
            baseURL: config.ai.openrouterUrl,
            defaultHeaders: {
                "HTTP-Referer": config.ai.openrouterReferer,
                "X-Title": config.ai.openrouterTitle
            }
        });
    }
    return client;
}

function normalizeSources(message, data) {
    const raw = [];
    const push = (s) => { if (s) raw.push(s); };

    if (message) {
        // OpenAI-style annotations: { type:"url_citation", url_citation:{url,title} }
        for (const a of (message.annotations || [])) {
            if (!a) continue;
            if (a.url_citation) push({ title: a.url_citation.title, url: a.url_citation.url });
            else if (a.url || a.uri) push({ title: a.title, url: a.url || a.uri });
        }
        // OpenRouter sometimes returns a flat citations array (urls or objects).
        for (const c of (message.citations || [])) {
            if (typeof c === "string") push({ title: c, url: c });
            else if (c) push({ title: c.title, url: c.url || c.uri });
        }
    }
    for (const c of (data && data.citations) || []) {
        if (typeof c === "string") push({ title: c, url: c });
        else if (c) push({ title: c.title, url: c.url || c.uri });
    }

    const seen = new Set();
    const out = [];
    for (const s of raw) {
        const url = String((s && s.url) || "").trim();
        if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
        seen.add(url);
        const title = String((s && s.title) || url).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200);
        out.push({ title: title || url, url: url.slice(0, 2000) });
        if (out.length >= 6) break;
    }
    return out;
}

// Standard OpenAI-compatible chat completion (no tools).
async function chat({ messages, timeoutMs = config.ai.timeoutMs } = {}) {
    if (!isConfigured()) throw new Error("OPENROUTER_NOT_CONFIGURED");
    if (!Array.isArray(messages) || !messages.length) throw new Error("OPENROUTER_NO_MESSAGES");

    const c = getClient();
    const resp = await c.chat.completions.create({
        model: config.ai.openrouterModel,
        temperature: config.ai.temperature,
        max_tokens: config.ai.maxTokens,
        messages
    }, { timeout: timeoutMs });

    const content = resp && resp.choices && resp.choices[0] && resp.choices[0].message && resp.choices[0].message.content;
    if (!content) throw new Error("OPENROUTER_EMPTY_RESPONSE");
    return String(content).trim();
}

// Live web search using OpenRouter's native server tool.
// Returns a finished answer plus real source citations.
async function webSearch({ query, instructions, timeoutMs = Math.max(config.ai.timeoutMs, 45000) } = {}) {
    if (!isConfigured()) throw new Error("OPENROUTER_NOT_CONFIGURED");

    const c = getClient();
    const messages = [];
    if (instructions) messages.push({ role: "system", content: instructions });
    messages.push({ role: "user", content: String(query || "") });

    const resp = await c.chat.completions.create({
        model: config.ai.openrouterModel,
        temperature: config.ai.temperature,
        max_tokens: config.ai.maxTokens,
        messages,
        tools: [{ type: "openrouter:web_search" }]
    }, { timeout: timeoutMs });

    const choice = resp && resp.choices && resp.choices[0];
    const message = choice && choice.message;
    const content = message && message.content;
    if (!content) throw new Error("OPENROUTER_EMPTY_RESPONSE");

    return {
        answer: String(content).trim(),
        sources: normalizeSources(message, resp)
    };
}

module.exports = {
    isConfigured,
    chat,
    webSearch
};
