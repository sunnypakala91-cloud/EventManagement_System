const { config } = require("../config/aiConfig");
const openrouterService = require("./openrouterService");

// =========================================================
// WEB SEARCH SERVICE
// Live external-information layer for the PBR VITS AI Assistant.
//
// Provider priority (auto-resolved in aiConfig.webSearch):
//   1. openrouter  -> OpenRouter native web search server tool
//                     { "type": "openrouter:web_search" }
//                     (uses the existing OPENROUTER_API_KEY)
//   2. duckduckgo  -> keyless DuckDuckGo Instant Answer API (fallback)
//   3. custom      -> generic configured endpoint
//
// The native provider returns a finished answer plus real source
// citations. Keyless/custom providers return raw snippets that are
// injected into the chat prompt as context.
//
// The API key is read server-side only and is NEVER sent to the
// frontend. `search()` never throws.
// =========================================================

const CURRENT_INFO_RE = new RegExp([
    "latest", "breaking", "today'?s?", "todays?", "current", "live\\b", "now\\b", "right now",
    "recent", "just announced", "news", "weather", "forecast", "temperature", "exchange rate",
    "stock price", "stock market", "scores?", "match result", "election results?", "as of today",
    "this week", "update", "headlines", "trending", "cricket", "football result", "gold rate",
    "covid", "budget 20", "new release", "market today", "currency rate", "fuel price",
    "prime minister", "president", "chief minister", "who is the current", "present"
].join("|"), "i");

// Heuristic: does the question request CURRENT / EXTERNAL data?
function needsWebSearch(text) {
    const lower = String(text || "").toLowerCase();
    if (!lower.trim()) return false;

    if (/latest|today|current|live|now|recent|breaking|just (now|announced)|as of/.test(lower)) return true;
    if (/news|weather|forecast|temperature|exchange rate|gold rate|fuel price|stock|scores?|results?/.test(lower)) return true;
    if (/\bwho is the (current|present)\b|\bpresent (prime minister|president|chief minister)\b/.test(lower)) return true;
    if (CURRENT_INFO_RE.test(lower)) return true;

    return false;
}

function isConfigured() {
    return config.webSearch.configured;
}

function getProvider() {
    return config.webSearch.resolvedProvider;
}

// Sanitize citations so only safe http(s) links/titles reach the UI.
function sanitizeSources(sources) {
    if (!Array.isArray(sources)) return [];
    const seen = new Set();
    const out = [];
    for (const s of sources) {
        if (!s) continue;
        const url = String(s.url || "").trim();
        if (!/^https?:\/\//i.test(url)) continue;
        if (seen.has(url)) continue;
        seen.add(url);
        const title = String(s.title || url).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 200);
        out.push({ title: title || url, url: url.slice(0, 2000) });
        if (out.length >= 6) break;
    }
    return out;
}

function formatSnippets(snippets, sourceName) {
    if (!Array.isArray(snippets)) return "";
    const clean = snippets.filter(s => s && String(s).trim()).slice(0, 6);
    if (!clean.length) return "";
    const src = sourceName ? ` (source: ${sourceName})` : "";
    return clean.map(s => `- ${String(s).trim()}`).join("\n") + src;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, { ...options, signal: controller.signal });
    } finally {
        clearTimeout(timer);
    }
}

// ---------- native: OpenRouter web search server tool ----------
// Uses { "type": "openrouter:web_search" } to get a finished,
// grounded answer plus real source citations from the live web.

async function searchOpenRouter(query) {
    if (!openrouterService.isConfigured()) return { ok: false, configured: false, provider: "openrouter" };
    try {
        const result = await openrouterService.webSearch({
            query,
            instructions: "You are the PBR VITS AI Assistant. Answer the user's question using live web search. Be direct, concise and factual. Use markdown. If the search returns nothing useful, say so clearly instead of guessing."
        });

        if (!result || !result.answer) {
            return { ok: false, configured: true, provider: "openrouter", error: "empty" };
        }

        return {
            ok: true,
            configured: true,
            provider: "openrouter",
            answer: result.answer,
            sources: sanitizeSources(result.sources)
        };
    } catch (err) {
        const msg = String((err && err.message) || "");
        let error = "search_failed";
        if (/401|403|invalid.*key|unauthor/i.test(msg)) error = "invalid_key";
        else if (/429|rate.?limit/i.test(msg)) error = "rate_limited";
        else if (/timeout|ETIMEDOUT|abort/i.test(msg)) error = "timeout";
        return { ok: false, configured: true, provider: "openrouter", error };
    }
}

// ---------- keyless: DuckDuckGo Instant Answer ----------

async function searchDuckDuckGo(query) {
    try {
        const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
        const res = await fetchWithTimeout(url, {}, 8000);
        if (!res.ok) return { ok: false, configured: true, provider: "duckduckgo" };
        const data = await res.json();

        const snippets = [];
        const sources = [];
        if (data.AbstractText) {
            snippets.push(data.AbstractText);
            if (data.AbstractURL) sources.push({ title: data.AbstractSource || "DuckDuckGo", url: data.AbstractURL });
        }
        if (Array.isArray(data.RelatedTopics)) {
            for (const t of data.RelatedTopics.slice(0, 4)) {
                if (t && t.Text) {
                    snippets.push(t.Text);
                    if (t.FirstURL) sources.push({ title: t.Text.slice(0, 80), url: t.FirstURL });
                }
            }
        }
        if (Array.isArray(data.Results)) {
            for (const r of data.Results.slice(0, 4)) {
                if (r && (r.Text || r.FirstURL)) {
                    snippets.push(r.Text || r.FirstURL);
                    if (r.FirstURL) sources.push({ title: r.Text ? r.Text.slice(0, 80) : r.FirstURL, url: r.FirstURL });
                }
            }
        }

        const deduped = [...new Set(snippets)];
        if (!deduped.length) return { ok: false, configured: true, provider: "duckduckgo", error: "no_results" };

        return {
            ok: true,
            configured: true,
            provider: "duckduckgo",
            rawText: formatSnippets(deduped, "DuckDuckGo Instant Answer"),
            snippets: deduped,
            sources: sanitizeSources(sources)
        };
    } catch (err) {
        return { ok: false, configured: true, provider: "duckduckgo", error: err.message };
    }
}

// ---------- custom generic endpoint ----------

async function searchCustom(query) {
    try {
        const apiUrl = (config.webSearch.apiUrl || "").trim();
        if (!apiUrl) return { ok: false, configured: false, provider: "custom" };

        const sep = apiUrl.includes("?") ? "&" : "?";
        let url = `${apiUrl}${sep}q=${encodeURIComponent(query)}`;
        if (config.webSearch.apiKey) url += `&key=${encodeURIComponent(config.webSearch.apiKey)}`;
        if (config.webSearch.engineId) url += `&engine_id=${encodeURIComponent(config.webSearch.engineId)}`;

        const res = await fetchWithTimeout(url, {
            method: "GET",
            headers: { "Content-Type": "application/json" }
        }, 10000);
        if (!res.ok) return { ok: false, configured: true, provider: "custom", error: `http_${res.status}` };

        const data = await res.json();
        const items = data.items || data.results || (data.data && (data.data.organic || data.data.results)) || [];
        const snippets = [];
        const sources = [];
        for (const it of (Array.isArray(items) ? items : []).slice(0, 6)) {
            const title = it.title || it.name || "";
            const snip = it.snippet || it.snipper || it.description || it.content || "";
            if (title || snip) snippets.push(`**${title}** — ${snip}${it.link ? ` (${it.link})` : ""}`);
            if (it.link) sources.push({ title, url: it.link });
        }

        if (!snippets.length) return { ok: false, configured: true, provider: "custom", error: "no_results" };

        return {
            ok: true,
            configured: true,
            provider: "custom",
            rawText: formatSnippets(snippets, "web search"),
            snippets,
            sources: sanitizeSources(sources)
        };
    } catch (err) {
        return { ok: false, configured: true, provider: "custom", error: err.message };
    }
}

// Perform a web search. Never throws.
async function search(query) {
    const provider = getProvider();
    if (provider === "openrouter") return await searchOpenRouter(query);
    if (provider === "custom" && config.webSearch.apiUrl) return await searchCustom(query);
    // default keyless fallback
    return await searchDuckDuckGo(query);
}

module.exports = {
    isConfigured,
    getProvider,
    needsWebSearch,
    sanitizeSources,
    search
};
