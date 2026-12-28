const { config } = require("../config/aiConfig");

// =========================================================
// VIDEO SERVICE
// - Concept mode (VIDEO_PROVIDER=concept)
//   Returns a clearly-labelled production package: title,
//   logline, storyboard and script. NO video file is rendered —
//   this is explicit and never faked.
// - Real provider mode
//   Requires VIDEO_PROVIDER=<name>, VIDEO_API_URL=<endpoint>
//   and optionally VIDEO_API_KEY=<key>. Handles BOTH:
//     * synchronous providers that return a video URL directly
//     * asynchronous providers that return a job/task id and a
//       status endpoint we poll until the video is ready
//   Provider-specific adapters stay isolated in this file.
// - Nothing configured  -> clear setup message, never pretend.
// =========================================================

const PROMPT_MAX_LENGTH = 1000;

function safeProviderMessage(raw, fallback) {
    const msg = String(raw || "").trim();
    const cleaned = msg
        .replace(/Bearer\s+[\w.\-]+/gi, "Bearer …")
        .replace(/(api[_-]?key|authorization)\s*[:=]?\s*["']?[\w.\-]{6,}/gi, "$1=…")
        .replace(/sk-[\w\-]{4,}/gi, "sk-…");
    const short = cleaned.length > 220 ? cleaned.slice(0, 220) + "…" : cleaned;
    return short || fallback;
}

// Best-effort human-readable message from a provider error body.
function extractErrorMessage(body) {
    const text = String(body || "");
    try {
        const j = JSON.parse(text);
        const m = j?.error?.message || j?.message || j?.error;
        if (m && typeof m === "string") return m;
    } catch (e) { /* not JSON */ }
    const m = text.match(/"message"\s*:\s*"([^"]+)"/i) || text.match(/"error"\s*:\s*"([^"]+)"/i);
    if (m && m[1]) return m[1];
    return text;
}

function classifyProviderFailure({ resp, bodyText, err, fetchError }) {
    if (fetchError && fetchError.name === "AbortError") {
        return { code: "NETWORK_TIMEOUT", message: "The video provider timed out. Please try again later." };
    }
    if (fetchError) {
        return { code: "NETWORK_ERROR", message: "Unable to reach the video provider. Check your internet connection and VIDEO_API_URL." };
    }
    if (!resp) {
        return { code: "PROVIDER_UNAVAILABLE", message: "The video provider is currently unavailable." };
    }
    const status = resp.status || 0;
    const body = String(bodyText || "");

    if (/safety|copyright|content.?policy|policy violation|blocked|inappropriate|not.?allowed|refused|cannot generate|can't generate|disallowed/i.test(body)) {
        return {
            code: "SAFETY_REJECTION",
            message: safeProviderMessage(
                extractErrorMessage(body),
                "The video provider rejected this prompt due to its content policy."
            )
        };
    }
    if (status === 401 || status === 403) {
        return { code: "INVALID_API_KEY", message: "The configured video provider rejected the API key. Check VIDEO_API_KEY in backend/.env." };
    }
    if (status === 429) {
        return { code: "RATE_LIMIT", message: "The video provider rate limit was reached. Try again later." };
    }
    if (status >= 500) {
        return { code: "PROVIDER_UNAVAILABLE", message: "The video provider is currently unavailable. Please try again later." };
    }
    if (status >= 400) {
        return { code: "PROVIDER_REQUEST_ERROR", message: safeProviderMessage(extractErrorMessage(body), "The video provider rejected the request. Please try a different prompt.") };
    }
    return { code: "PROVIDER_ERROR", message: safeProviderMessage(extractErrorMessage(body), "The video provider returned an error. Please try again later.") };
}

// ---------- concept package ----------

function buildVideoPackage(prompt, duration) {
    const title = prompt
        ? prompt.replace(/\b(video|reel|film|storyboard|create|generate|make|a|an|the)\b/gi, " ")
            .replace(/\s+/g, " ")
            .trim()
            .replace(/^(of|for|about|in|on|at|to|from|with|showing|featuring)\s+/i, "")
            .trim()
        : "";
    const cleanTitle = title ? title.charAt(0).toUpperCase() + title.slice(1) : "Untitled Travel Film";

    const scenes = [
        {
            scene: 1,
            shot: "Establishing wide shot",
            visual: "Breathtaking aerial / drone establishing shot of the destination at golden hour",
            narration: "Every journey begins with a single step — and yours starts here, in a place built for wonder.",
            duration: "0:00 – 0:08"
        },
        {
            scene: 2,
            shot: "Slow travel montage",
            visual: "Cinematic close-ups of landscapes, culture, local food and iconic landmarks",
            narration: "Discover the colours, flavours and stories that make this destination unforgettable.",
            duration: "0:08 – 0:20"
        },
        {
            scene: 3,
            shot: "People & experiences",
            visual: "Joyful travellers, guided tours, hotel stays and authentic experiences",
            narration: "Stay in comfort. Explore with experts. Create memories that last a lifetime.",
            duration: "0:20 – 0:32"
        },
        {
            scene: 4,
            shot: "Call to action",
            visual: "Dynamic title cards with booking CTA, contact and a signature Tourism Explorer brand moment",
            narration: "Your adventure is waiting. Book now with Tourism Explorer.",
            duration: "0:32 – 0:40"
        }
    ];

    return {
        concept: {
            title: cleanTitle,
            tagline: "A cinematic journey through the heart of India.",
            logline: `A short, emotionally-driven promotional film showcasing ${cleanTitle} as the perfect next travel destination with Tourism Explorer.`,
            targetDuration: duration || "40 seconds",
            format: "1920x1080 (16:9), landscape, 24/30 FPS"
        },
        storyboard: scenes,
        voiceoverScript: scenes.map(s => `[Scene ${s.scene} — ${s.shot}]\nNarrator: "${s.narration}"`).join("\n\n"),
        notes: [
            "Download this project package and hand it to a video editor / AI video tool to render the final film.",
            "No video file was generated — this is a ready-to-produce concept & script.",
            "To generate an actual video, configure a real provider (VIDEO_PROVIDER + VIDEO_API_URL in backend/.env)."
        ]
    };
}

function renderPackageMarkdown(pkg) {
    const storyboard = pkg.storyboard
        .map(s => `**Scene ${s.scene}** — ${s.shot} (${s.duration})\n- Shot: ${s.visual}\n- Narration: ${s.narration}`)
        .join("\n");

    return `## 🎬 ${pkg.concept.title}

**Logline:** ${pkg.concept.logline}

**Format:** ${pkg.concept.format} • Target duration: ${pkg.concept.targetDuration}

### Storyboard & Script
${storyboard}

### Voiceover Script
${pkg.voiceoverScript}

> This is a ready-to-produce **concept package** — no video was generated.`;
}

// ---------- video URL extraction (many provider shapes) ----------

function getDeep(obj, path) {
    if (!obj) return undefined;
    let cur = obj;
    for (const key of path.split(".")) {
        if (cur == null) return undefined;
        cur = cur[key];
    }
    return cur;
}

function pickUrl(data) {
    if (!data) return null;
    if (typeof data === "string") return /^https?:\/\//i.test(data) ? data : null;

    const paths = [
        "videoUrl", "url", "output", "download_url", "video_url", "result_url",
        "output_url", "file_url", "source_url", "result.videoUrl", "result.url",
        "data.videoUrl", "data.url", "data.output", "data.download_url",
        "data.data.videoUrl", "data.data.url", "outputs.0.url", "outputs.0.video_url",
        "results.0.url", "assets.0.url", "videos.0.url", "videos.0.video_url"
    ];
    for (const p of paths) {
        const v = getDeep(data, p);
        if (typeof v === "string" && /^https?:\/\/(data:|blob:)/i.test(v)) {
            if (/^https?:\/\//i.test(v)) return v;
        }
    }
    // recursive scan as a last resort
    return scanForUrl(data);
}

function scanForUrl(obj, depth = 0) {
    if (depth > 4 || !obj || typeof obj !== "object") return null;
    if (Array.isArray(obj)) {
        for (const item of obj) {
            const r = scanForUrl(item, depth + 1);
            if (r) return r;
        }
        return null;
    }
    for (const key of Object.keys(obj)) {
        // skip administrative URLs (status/poll/callback/api/check) — not media files
        if (/status|poll|callback|api|check|webhook|endpoint/i.test(key)) continue;
        if (/url|video|output|download|file|src/i.test(key)) {
            const v = obj[key];
            if (typeof v === "string" && /^https?:\/\//i.test(v)) return v;
        }
        const r = scanForUrl(obj[key], depth + 1);
        if (r) return r;
    }
    return null;
}

function getStatus(data) {
    if (!data) return "";
    const v = getDeep(data, "status") || getDeep(data, "state") || getDeep(data, "job.status");
    return String(v || "").toLowerCase();
}

const DONE_STATUS = ["completed", "complete", "succeeded", "success", "done", "ready", "finished", "processed"];
const FAIL_STATUS = ["failed", "failure", "error", "errored", "cancelled", "canceled", "rejected"];

function jobIdFrom(data) {
    if (!data) return null;
    return (
        data.task_id || data.job_id || data.generation_id || data.video_id ||
        data.id || data.request_id || data.generation_request_id ||
        getDeep(data, "data.task_id") || getDeep(data, "data.job_id") || getDeep(data, "data.id")
    ) || null;
}

// ---------- generation ----------

async function generateVideo({ prompt, duration }) {
    const cleanPrompt = String(prompt || "").trim();
    if (!cleanPrompt) {
        return { ok: false, code: "EMPTY_PROMPT", message: "Please describe the video you would like to create." };
    }
    if (cleanPrompt.length > PROMPT_MAX_LENGTH) {
        return {
            ok: false,
            code: "PROMPT_TOO_LONG",
            message: `Your video prompt is too long (${cleanPrompt.length} characters). Please keep it under ${PROMPT_MAX_LENGTH} characters.`
        };
    }

    const provider = (config.video.provider || "").trim().toLowerCase();

    // ---- concept mode: script/storyboard package, clearly labelled ----
    if (provider === "concept") {
        const pkg = buildVideoPackage(cleanPrompt, duration);
        return {
            ok: true,
            type: "video_concept",
            provider: "concept",
            title: pkg.concept.title,
            script: pkg.voiceoverScript,
            storyboard: pkg.storyboard,
            package: pkg,
            markdown: renderPackageMarkdown(pkg),
            message: "Video concept generated — no video file was rendered. This is a ready-to-produce script & storyboard package."
        };
    }

    // ---- nothing configured ----
    if (!provider) {
        return {
            ok: false,
            code: "PROVIDER_NOT_CONFIGURED",
            message: "Video generation is not configured yet. Add VIDEO_PROVIDER to backend/.env:\n" +
                "- VIDEO_PROVIDER=concept (returns a script/storyboard concept, no video file) OR\n" +
                "- VIDEO_PROVIDER=<provider> + VIDEO_API_URL=<endpoint> + VIDEO_API_KEY=<key> (generates a real video).\n" +
                "While it's not configured, I truly can't render a video for you."
        };
    }

    // ---- real provider ----
    if (!config.video.apiUrl) {
        return {
            ok: false,
            code: "PROVIDER_NOT_CONFIGURED",
            message: `Video provider "${config.video.provider}" is set but VIDEO_API_URL is missing. Add VIDEO_API_URL (${config.video.apiKey ? "" : "and VIDEO_API_KEY if required "})to backend/.env to generate real videos.`
        };
    }

    try {
        const headers = { "Content-Type": "application/json" };
        if (config.video.apiKey) headers["Authorization"] = `Bearer ${config.video.apiKey}`;

        const body = { prompt: cleanPrompt };
        if (duration) body.duration = Number(String(duration).match(/\d+/)?.[0]) || 8;

        const resp = await fetchWithTimeout(config.video.apiUrl, {
            method: "POST",
            headers,
            body: JSON.stringify(body)
        }, 60000);
        const text = await resp.text();
        if (!resp.ok) return toFailure(classifyProviderFailure({ resp, bodyText: text }));

        let data = null;
        try { data = JSON.parse(text); } catch (e) { /* non-JSON */ }

        const jobId = jobIdFrom(data);
        const status = getStatus(data);

        // ASYNC flow: provider returned a job/task id -> poll until done.
        if (jobId && !isSyncDone(data)) {
            const pollResult = await pollUntilDone({ apiUrl: config.video.apiUrl, headers, jobId, submitData: data });
            if (!pollResult.ok) return pollResult;
            data = pollResult.data;
        }

        const url = jobId ? pickUrl(data) : (pickUrl(data) || undefined);
        if (!url) {
            return {
                ok: false,
                code: "MALFORMED_RESPONSE",
                message: "The video provider responded but did not return a video file. Check the response shape expected by VIDEO_API_URL."
            };
        }
        return {
            ok: true,
            type: "video",
            provider,
            videoUrl: url,
            prompt: cleanPrompt,
            message: "Video generated successfully."
        };
    } catch (err) {
        console.error("Video generation error:", err.message);
        return toFailure(classifyProviderFailure({ fetchError: err }));
    }
}

// Decides whether the submit response already contains a finished video.
function isSyncDone(data) {
    const s = getStatus(data);
    if (s && (DONE_STATUS.includes(s) || FAIL_STATUS.includes(s))) {
        return pickUrl(data) ? true : FAIL_STATUS.includes(s);
    }
    return !!pickUrl(data);
}

// Polls an async provider until the job is complete / failed / times out.
async function pollUntilDone({ apiUrl, headers, jobId, submitData }) {
    const statusUrl =
        submitData?.status_url || submitData?.poll_url || submitData?.polling_url ||
        submitData?.check_url || submitData?.callback_url ||
        `${apiUrl.replace(/\/$/, "")}/${jobId}`;

    const maxAttempts = Number(config.video.pollAttempts || 30);
    const pollMs = Number(config.video.pollIntervalMs || 4000);

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        await sleep(pollMs);
        let resp;
        try {
            resp = await fetchWithTimeout(statusUrl, { method: "GET", headers }, 30000);
        } catch (e) {
            continue; // transient poll failure -> keep retrying
        }
        const text = await resp.text().catch(() => "");
        if (!resp.ok) continue;

        let data = null;
        try { data = JSON.parse(text); } catch (e) { continue; }

        const s = getStatus(data);
        if (DONE_STATUS.includes(s) && pickUrl(data)) {
            return { ok: true, data };
        }
        if (FAIL_STATUS.includes(s)) {
            const msg = data?.message || data?.error?.message || data?.error || "The video generation job failed.";
            return { ok: false, code: "PROVIDER_ERROR", message: `${safeProviderMessage(msg, "The video provider reported the job failed.")}` };
        }
        const url = pickUrl(data);
        if (url && !s) return { ok: true, data }; // some providers add the URL without a status
    }

    return {
        ok: false,
        code: "JOB_TIMEOUT",
        message: "The video generation job is taking too long. Try again later or check the provider dashboard for the job."
    };
}

function toFailure(failure) {
    return { ok: false, code: failure.code || "PROVIDER_ERROR", message: failure.message };
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function fetchWithTimeout(url, options = {}, timeoutMs = 60000) {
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
    generateVideo,
    buildVideoPackage
};