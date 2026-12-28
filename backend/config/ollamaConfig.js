require("dotenv").config();

// =========================================================
// OLLAMA (LOCAL LLM) CONFIG + URL HELPERS
// Central helpers used by the chatbot & itinerary routes to
// resolve the local Ollama endpoint/model from env.
//
// Env (all optional):
//   OLLAMA_URL     -> primary (http://localhost:11434)
//   OLLAMA_BASE_URL-> fallback (older alias)
//   OLLAMA_MODEL   -> installed model, e.g. qwen2.5:1.5b
// =========================================================

const clean = (v) => (v || "").trim().replace(/\/+$/, "");

function getOllamaUrl() {
    return clean(process.env.OLLAMA_URL) || clean(process.env.OLLAMA_BASE_URL) || "";
}

function handleOllamaUrl() {
    return getOllamaUrl();
}

function getOllamaModel() {
    return (process.env.OLLAMA_MODEL || "").trim() || "qwen2.5:1.5b";
}

module.exports = {
    getOllamaUrl,
    handleOllamaUrl,
    getOllamaModel
};
