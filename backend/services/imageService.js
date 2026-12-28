const { config } = require("../config/aiConfig");

// =========================================================
// IMAGE SERVICE
// - Image generation via a REAL configured provider.
// - Providers:
//     pollinations  -> free, keyless hosted provider
//                     (IMAGE_PROVIDER=pollinations)
//     openai        -> OpenAI-compatible images endpoint
//                     (needs IMAGE_API_KEY; IMAGE_API_URL
//                      optional / defaults to api.openai.com)
//     custom        -> any OpenAI-compatible image API
//                     (needs IMAGE_API_URL + IMAGE_API_KEY)
// - Image enhancement (server-side processing with jimp)
// Secrets come from backend/.env only. Never crash when a
// provider/key is missing — return a friendly configuration
// error. Provider failures are classified so the frontend gets
// useful, differentiated messages — we never invent an image.
// =========================================================

const PROMPT_MAX_LENGTH = 1000;

// Copies values that are safe to show to users / logs. Provider error
// bodies can be noisy — we keep only a short human-safe snippet so an
// API key or server internals are never leaked.
function safeProviderMessage(raw, fallback) {
    const msg = String(raw || "").trim();
    const cleaned = msg
        .replace(/Bearer\s+[\w.\-]+/gi, "Bearer …")
        .replace(/(api[_-]?key|authorization)\s*[:=]?\s*["']?[\w.\-]{6,}/gi, "$1=…")
        .replace(/sk-[\w\-]{4,}/gi, "sk-…");
    const max = 220;
    const short = cleaned.length > max ? cleaned.slice(0, max) + "…" : cleaned;
    return short || fallback;
}

// Best-effort human-readable message from a provider error body.
function extractErrorMessage(body) {
    const text = String(body || "");
    try {
        const j = JSON.parse(text);
        const m = j?.error?.message || j?.message || j?.error || (j?.error && typeof j.error === "object" ? j.error.error : null);
        if (m && typeof m === "string") return m;
    } catch (e) { /* not JSON */ }
    const m = text.match(/"message"\s*:\s*"([^"]+)"/i) || text.match(/"error"\s*:\s*"([^"]+)"/i);
    if (m && m[1]) return m[1];
    return text;
}

// Classify a provider HTTP response / fetch error into a useful,
// differentiated message. Never returns the generic "temporarily
// unavailable" unless the provider really was unreachable.
function classifyProviderFailure({ resp, bodyText, err, fetchError }) {
    if (fetchError && fetchError.name === "AbortError") {
        return { code: "NETWORK_TIMEOUT", message: "The image provider timed out. Please try again later." };
    }
    if (fetchError) {
        return { code: "NETWORK_ERROR", message: "Unable to reach the image provider. Check your internet connection and IMAGE_API_URL." };
    }
    if (!resp) {
        return { code: "PROVIDER_UNAVAILABLE", message: "The image provider is currently unavailable." };
    }

    const status = resp.status || 0;
    const body = String(bodyText || "");

    // Provider policy / safety rejection (e.g. public figures, gore, etc.)
    if (/safety|copyright|content.?policy|policy violation|blocked|inappropriate|not.?allowed|refused|banned|cannot generate|can't generate|disallowed|hate speech|nudity/i.test(body)) {
        return {
            code: "SAFETY_REJECTION",
            message: safeProviderMessage(
                extractErrorMessage(body),
                "The image provider rejected this prompt due to its content policy."
            )
        };
    }

    if (status === 401 || status === 403) {
        return { code: "INVALID_API_KEY", message: "The configured image provider rejected the API key. Check IMAGE_API_KEY in backend/.env." };
    }
    if (status === 429) {
        return { code: "RATE_LIMIT", message: "The image provider rate limit was reached. Try again later." };
    }
    if (status >= 500) {
        return { code: "PROVIDER_UNAVAILABLE", message: "The image provider is currently unavailable. Please try again later." };
    }
    if (status >= 400) {
        return { code: "PROVIDER_REQUEST_ERROR", message: safeProviderMessage(extractErrorMessage(body), "The image provider rejected the request. Please try a different prompt.") };
    }
    return { code: "PROVIDER_ERROR", message: safeProviderMessage(extractErrorMessage(body), "The image provider returned an error. Please try again later.") };
}

function missingConfigMessage(what) {
    return {
        ok: false,
        code: "PROVIDER_NOT_CONFIGURED",
        message: `Image generation is not configured yet. Add ${what} to backend/.env and set IMAGE_PROVIDER to a supported provider (e.g. pollinations, openai, or custom).`
    };
}

// ---------- GENERATION ----------

async function generateImage({ prompt, width = 1024, height = 1024, seed } = {}) {
    const cleanPrompt = String(prompt || "").trim();
    if (!cleanPrompt) {
        return { ok: false, code: "EMPTY_PROMPT", message: "Please describe the image you would like to generate." };
    }
    if (cleanPrompt.length > PROMPT_MAX_LENGTH) {
        return {
            ok: false,
            code: "PROMPT_TOO_LONG",
            message: `Your image prompt is too long (${cleanPrompt.length} characters). Please keep it under ${PROMPT_MAX_LENGTH} characters.`
        };
    }

    const provider = (config.image.provider || "").trim().toLowerCase();

    try {
        switch (provider) {
            // ---- OpenAI-compatible endpoint (API key required) ----
            case "openai": {
                if (!config.image.apiKey) return missingConfigMessage("IMAGE_API_KEY");
                const base = (config.image.apiUrl || "https://api.openai.com/v1").replace(/\/$/, "");
                const resp = await fetchWithTimeout(`${base}/images/generations`, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${config.image.apiKey}`
                    },
                    body: JSON.stringify({
                        model: config.image.model || "gpt-image-1",
                        prompt: cleanPrompt,
                        n: 1,
                        size: (config.image.size && config.image.size.includes("x")) ? config.image.size : "1024x1024"
                    })
                }, 60000);
                const text = await resp.text();
                if (!resp.ok) return toServiceFailure(classifyProviderFailure({ resp, bodyText: text }));

                let data = null;
                try { data = JSON.parse(text); } catch (e) { /* malformed */ }
                const url = extractImageUrl(data);
                if (!url) return { ok: false, code: "MALFORMED_RESPONSE", message: "The image provider responded but did not return an image file. Check IMAGE_PROVIDER / IMAGE_API_URL and try again." };
                return { ok: true, imageUrl: asDataUrlIfBase64(url), provider: "openai", prompt: cleanPrompt };
            }

            // ---- Custom OpenAI-compatible provider ----
            case "custom": {
                if (!config.image.apiKey || !config.image.apiUrl) {
                    return missingConfigMessage(config.image.apiUrl ? "IMAGE_API_KEY" : "IMAGE_API_URL and IMAGE_API_KEY");
                }
                const resp = await fetchWithTimeout(config.image.apiUrl, {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "Authorization": `Bearer ${config.image.apiKey}`
                    },
                    body: JSON.stringify({
                        ...(config.image.model ? { model: config.image.model } : {}),
                        prompt: cleanPrompt,
                        n: 1,
                        size: (config.image.size && config.image.size.includes("x")) ? config.image.size : "1024x1024",
                        width,
                        height,
                        ...(seed ? { seed } : {})
                    })
                }, 60000);
                const text = await resp.text();
                if (!resp.ok) return toServiceFailure(classifyProviderFailure({ resp, bodyText: text }));

                let data = null;
                try { data = JSON.parse(text); } catch (e) { /* malformed */ }
                const url = extractImageUrl(data);
                if (!url) return { ok: false, code: "MALFORMED_RESPONSE", message: "The custom image provider responded but did not return an image file. Check the expected response shape of IMAGE_API_URL." };
                return { ok: true, imageUrl: asDataUrlIfBase64(url), provider: "custom", prompt: cleanPrompt };
            }

            // ---- Stability (needs the matched API format; not wired by default) ----
            case "stability": {
                return {
                    ok: false,
                    code: "PROVIDER_NOT_CONFIGURED",
                    message: "The Stability provider needs a matching IMAGE_API_URL and IMAGE_API_KEY with its specific multipart API format. Use IMAGE_PROVIDER=pollinations (free), openai, or custom for a supported OpenAI-compatible endpoint."
                };
            }

            // ---- Pollinations: free, keyless, real hosted image service ----
            case "pollinations": {
                const w = Math.min(Math.max(parseInt(width, 10) || 1024, 256), 1024);
                const h = Math.min(Math.max(parseInt(height, 10) || 1024, 256), 1024);
                const seedParam = seed ? `&seed=${encodeURIComponent(seed)}` : "";
                const imgUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=${w}&height=${h}&nologo=true${seedParam}`;
                // The image is generated by the provider when the browser requests this URL.
                // No blocking HEAD probe — those false-fail in some networks and caused the old
                // misleading "temporarily unavailable" message. The frontend shows an honest
                // provider error if the image actually fails to load.
                return { ok: true, imageUrl: imgUrl, provider: "pollinations", aspect: `${w}x${h}`, prompt: cleanPrompt };
            }

            // ---- Nothing configured / unknown provider ----
            default:
                return missingConfigMessage("IMAGE_PROVIDER and IMAGE_API_KEY");
        }
    } catch (err) {
        console.error("Image generation error:", err.message);
        return toServiceFailure(classifyProviderFailure({ fetchError: err }));
    }
}

function toServiceFailure(failure) {
    return { ok: false, code: failure.code || "PROVIDER_ERROR", message: failure.message };
}

// Pulls an image URL / b64 out of the many shapes providers return.
function extractImageUrl(data) {
    if (!data) return null;
    const direct =
        data.imageUrl || data.url || data.output ||
        data?.data?.data?.url || data?.data?.data?.b64_json ||
        data?.data?.url || data?.data?.b64_json ||
        (Array.isArray(data.data) ? data.data[0] : data?.data)?.url ||
        (Array.isArray(data.data) ? data.data[0] : data?.data)?.b64_json;
    if (direct) return direct;
    return extractDeepUrl(data);
}

function extractDeepUrl(data) {
    if (!data || typeof data !== "object") return null;
    if (typeof data === "string") return data;
    const first = (data.data && (Array.isArray(data.data) ? data.data[0] : data.data)) || data.result || data.output || data;
    if (!first || typeof first !== "object") return null;
    const url = first.url || first.image_url || first.imageUrl || first.output_url || first.result_url || first.download_url;
    if (url) return url;
    const b64 = first.b64_json || first.base64 || first.image_b64;
    if (b64) return `data:image/png;base64,${String(b64).replace(/^data:image\/[a-z0-9.+-]+;base64,/i, "")}`;
    if (typeof first === "object") {
        for (const k of Object.keys(first)) {
            const v = extractImageUrl(first[k]);
            if (v) return v;
        }
    }
    return null;
}

function asDataUrlIfBase64(url) {
    if (typeof url === "string" && /^data:image/i.test(url)) return url;
    return url;
}

// ---------- ENHANCEMENT ----------

async function enhanceImage({ dataUrl, operation = "enhance", format = "png" }) {
    if (!dataUrl || !String(dataUrl).startsWith("data:image")) {
        return { ok: false, code: "INVALID_IMAGE", message: "Please upload a valid image (PNG, JPG/JPEG, WebP, or GIF)." };
    }

    const mimeMatch = String(dataUrl).match(/^data:image\/([a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (!mimeMatch) {
        return { ok: false, code: "INVALID_IMAGE", message: "Unsupported image type. Upload a PNG, JPG, WebP, or GIF file." };
    }

    const mime = mimeMatch[1].toLowerCase();
    if (!["png", "jpeg", "jpg", "webp", "gif"].includes(mime)) {
        return { ok: false, code: "INVALID_IMAGE", message: "Unsupported image type. Upload a PNG, JPG, WebP, or GIF file." };
    }

    let buffer;
    try {
        buffer = Buffer.from(mimeMatch[2], "base64");
    } catch (e) {
        return { ok: false, code: "INVALID_IMAGE", message: "The uploaded image data could not be read." };
    }

    if (buffer.length > config.session.maxUploadBytes) {
        return { ok: false, code: "FILE_TOO_LARGE", message: "The uploaded image is too large. Please upload an image smaller than 5 MB." };
    }

    // Background removal & old-photo restoration need a dedicated ML/AI provider.
    const unsupportedOps = new Set(["background", "remove_background", "restore", "colorize"]);
    const opKey = String(operation).toLowerCase().replace(/\s+/g, "_");
    if (unsupportedOps.has(opKey)) {
        return {
            ok: false,
            code: "UNSUPPORTED_OP",
            message: "That effect (background removal / photo restoration) isn't available right now. Your image is safe and unchanged — you can still enhance brightness, sharpness, contrast, or upscale it."
        };
    }

    let Jimp = null;
    try {
        Jimp = require("jimp");
    } catch (e) {
        return { ok: false, code: "SERVICE_UNAVAILABLE", message: "I'm unable to enhance images right now. Please try again later." };
    }

    try {
        const image = await Jimp.read(buffer);
        switch (opKey) {
            case "brightness":
            case "brighten":
                image.brightness(0.12);
                break;
            case "sharpen":
                image.sharpen(1);
                break;
            case "upscale":
                image.scale(2);
                break;
            case "contrast":
                image.contrast(0.2);
                break;
            default: // enhance: brightness + contrast + sharpen combo
                image.brightness(0.08).contrast(0.12).sharpen(1);
                break;
        }

        const outFormat = format === "jpeg" || mime === "jpeg" || mime === "jpg" ? Jimp.MIME_JPEG : Jimp.MIME_PNG;
        const resultBuffer = await image.getBufferAsync(outFormat);
        const ext = outFormat === Jimp.MIME_JPEG ? "jpeg" : "png";
        return {
            ok: true,
            dataUrl: `data:image/${ext};base64,${resultBuffer.toString("base64")}`,
            mime: outFormat,
            operation: opKey,
            originalSize: buffer.length,
            resultSize: resultBuffer.length
        };
    } catch (err) {
        console.error("Image enhancement error:", err.message);
        return { ok: false, code: "PROCESSING_ERROR", message: "Your image could not be processed. Please try another image." };
    }
}

// ---------- HELPERS ----------

function fetchWithTimeout(url, options = {}, timeoutMs = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return new Promise((resolve, reject) => {
        fetch(url, { ...options, signal: controller.signal })
            .then(resolve)
            .catch(err => {
                if (err && err.name === "AbortError") {
                    const e = new Error("Request timed out");
                    e.name = "AbortError";
                    reject(e);
                } else {
                    reject(err);
                }
            })
            .finally(() => clearTimeout(timer));
    });
}

module.exports = {
    generateImage,
    enhanceImage
};