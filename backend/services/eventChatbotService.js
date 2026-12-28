// =========================================================
// AI CHATBOT INTEGRATION
// EVENT CHATBOT SERVICE
// Project-aware assistant for the PBR VITS College Event
// Management System. It answers project questions from the
// LIVE MySQL database (source of truth) and falls back to the
// existing general AI engine (aiService / Ollama / local) for
// general-purpose questions. It never invents project facts
// and never exposes credentials or other users' private data.
// =========================================================

const { pool } = require("../db");
const ai = require("./aiService");
const { config } = require("../config/aiConfig");

const MAX_HISTORY = (config && config.session && config.session.maxHistory) || 12;

// In-memory short-term conversation memory (per session id).
const sessions = new Map();

function getSession(sessionId) {
    const id = sessionId || "default";
    if (!sessions.has(id)) {
        sessions.set(id, { history: [], lastEvents: [], at: Date.now() });
    }
    const s = sessions.get(id);
    s.at = Date.now();
    return s;
}

function pruneSessions() {
    if (sessions.size <= 300) return;
    const cutoff = Date.now() - 60 * 60 * 1000;
    for (const [k, v] of sessions) {
        if (v.at < cutoff) sessions.delete(k);
    }
}

// ---------- small text helpers ----------

function normalize(text) {
    return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function formatDate(value) {
    if (!value) return "N/A";
    try {
        return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
    } catch {
        return String(value);
    }
}

function formatTime(value) {
    if (!value) return "N/A";
    const parts = String(value).split(":");
    let hours = parseInt(parts[0], 10);
    const minutes = parts[1] || "00";
    const ampm = hours >= 12 ? "PM" : "AM";
    hours = hours % 12 || 12;
    return `${hours}:${minutes} ${ampm}`;
}

function availableSeats(e) {
    return Math.max(0, Number(e.max_participants || 0) - Number(e.registered_count || 0));
}

function formatEventRow(e) {
    return `• **${e.event_name}** (${e.category}) — ${formatDate(e.event_date)} at ${formatTime(e.event_time)}\n` +
        `   Venue: ${e.venue} | Organizer: ${e.organizer}\n` +
        `   Status: ${e.status} | Seats left: ${availableSeats(e)} / ${e.max_participants} | Reg. deadline: ${formatDate(e.registration_deadline)}`;
}

// ---------- security / privacy guards ----------

function isSecuritySensitive(text) {
    const t = normalize(text);
    const credentialWords = /(password|passwd|secret|api[\s_-]?key|access[\s_-]?token|jwt|private[\s_-]?key|credential|db_pass|db_password|connection[\s_-]?string)/;
    const exposureVerbs = /(show|give|tell|reveal|print|display|what|list|read|expose|share|send|provide|get|dump|find)/;
    const secretSources = /(\.env|environment variable|env file|config file|database|db\b|server|source code|internal|token)/;

    if (credentialWords.test(t) && (exposureVerbs.test(t) || secretSources.test(t))) return true;
    if (/(\.env|environment variable|connection string|jwt secret|private key)/.test(t)) return true;
    if (/(execute|run|drop|delete|truncate|update|insert)\s+(sql|query|command|shell)|sql\s*injection|select\s+\*\s+from\s+users/.test(t)) return true;
    return false;
}

function isPrivacyViolation(text) {
    const t = normalize(text);
    if (/(other|another|someone else|every other|all users|all students|every student|everyone).*(registration|registrations|email|phone|password|profile|private|contact)/.test(t)) return true;
    if (/(email|phone|password|profile)\s+of\s+(another|other|someone|some|the other)/.test(t)) return true;
    if (/(all|every|list of)\s+(students|users)\s*(emails?|phones?|passwords?|contacts?)/.test(t)) return true;
    return false;
}

const SECURITY_REFUSAL = {
    action: "CHAT",
    reply: "I can't share passwords, API keys, tokens, `.env` values, database credentials, or any internal security information. 🔒 If you're an administrator who needs configuration help, please use the official project documentation or contact the system maintainer.",
    suggestions: ["What events are available?", "How do I register?", "How does this website work?"]
};

const PRIVACY_REFUSAL = {
    action: "CHAT",
    reply: "I can only help with **your own** account data. I won't expose another user's registrations, contact details, or private information. 🔒 Please log in to ask about your own registrations.",
    suggestions: ["My registrations", "What events are available?", "How do I register?"]
};

// ---------- live database access (parameterized) ----------

async function queryEvents({ status, category, search, upcoming, limit = 50 } = {}) {
    let sql = `
        SELECT
            e.event_id,
            e.event_name,
            e.category,
            e.description,
            DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
            e.event_time,
            e.venue,
            e.organizer,
            DATE_FORMAT(e.registration_deadline, '%Y-%m-%d') AS registration_deadline,
            e.max_participants,
            e.image,
            e.status,
            (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.event_id AND r.status != 'Cancelled') AS registered_count
        FROM events e
        WHERE 1=1
    `;
    const params = [];

    if (status) {
        sql += " AND e.status = ?";
        params.push(status);
    }
    if (category) {
        sql += " AND e.category = ?";
        params.push(category);
    }
    if (search) {
        sql += " AND (e.event_name LIKE ? OR e.description LIKE ? OR e.venue LIKE ? OR e.organizer LIKE ?)";
        const s = `%${search}%`;
        params.push(s, s, s, s);
    }
    if (upcoming) {
        sql += " AND e.event_date >= CURDATE()";
    }

    sql += " ORDER BY e.event_date ASC, e.event_time ASC LIMIT ?";
    params.push(Number(limit));

    const [rows] = await pool.query(sql, params);
    return rows;
}

async function getEventById(id) {
    const [rows] = await pool.query(
        `SELECT e.event_id, e.event_name, e.category, e.description,
                DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date, e.event_time,
                e.venue, e.organizer,
                DATE_FORMAT(e.registration_deadline, '%Y-%m-%d') AS registration_deadline,
                e.max_participants, e.image, e.status,
                (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.event_id AND r.status != 'Cancelled') AS registered_count
         FROM events e WHERE e.event_id = ?`,
        [id]
    );
    return rows[0] || null;
}

async function findEventsByKeywords(keywords, limit = 5) {
    if (!keywords || !keywords.length) return [];
    const clauses = [];
    const params = [];
    for (const k of keywords) {
        clauses.push("(e.event_name LIKE ? OR e.description LIKE ? OR e.category LIKE ? OR e.organizer LIKE ?)");
        const s = `%${k}%`;
        params.push(s, s, s, s);
    }
    const sql = `
        SELECT e.event_id, e.event_name, e.category, e.description,
               DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date, e.event_time,
               e.venue, e.organizer,
               DATE_FORMAT(e.registration_deadline, '%Y-%m-%d') AS registration_deadline,
               e.max_participants, e.image, e.status,
               (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.event_id AND r.status != 'Cancelled') AS registered_count
        FROM events e
        WHERE (${clauses.join(" OR ")})
        ORDER BY e.event_date ASC
        LIMIT ?`;
    params.push(Number(limit));
    const [rows] = await pool.query(sql, params);

    // Score by how many keywords appear in the event name (best name match first).
    const scored = rows.map(e => {
        const name = normalize(e.event_name);
        let score = 0;
        for (const k of keywords) {
            if (name.includes(k)) score += 3;
            else if (normalize(e.description).includes(k)) score += 1;
        }
        return { e, score };
    }).sort((a, b) => b.score - a.score);

    return scored.map(s => s.e);
}

async function getLatestAnnouncements(limit = 5) {    const [rows] = await pool.query(
        `SELECT announcement_id, title, description,
                DATE_FORMAT(created_at, '%d %b %Y, %h:%i %p') AS formatted_date
         FROM announcements ORDER BY created_at DESC LIMIT ?`,
        [Number(limit)]
    );
    return rows;
}

async function getMyRegistrations(userId) {
    const [rows] = await pool.query(
        `SELECT r.registration_id, r.status AS registration_status,
                DATE_FORMAT(r.registration_date, '%Y-%m-%d') AS registration_date,
                e.event_id, e.event_name, e.category,
                DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
                e.event_time, e.venue, e.organizer, e.status AS event_status
         FROM registrations r
         JOIN events e ON r.event_id = e.event_id
         WHERE r.user_id = ?
         ORDER BY e.event_date DESC`,
        [userId]
    );
    return rows;
}

async function getAdminStats() {
    const [[eventsCount]] = await pool.query("SELECT COUNT(*) AS total FROM events");
    const [[upcoming]] = await pool.query("SELECT COUNT(*) AS total FROM events WHERE event_date >= CURDATE() AND status != 'Cancelled'");
    const [[registrations]] = await pool.query("SELECT COUNT(*) AS total FROM registrations WHERE status != 'Cancelled'");
    const [[students]] = await pool.query("SELECT COUNT(*) AS total FROM users WHERE role = 'student'");
    const [[announcements]] = await pool.query("SELECT COUNT(*) AS total FROM announcements");
    const [[feedbackCount]] = await pool.query("SELECT COUNT(*) AS total FROM feedback");
    const [[avgRating]] = await pool.query("SELECT ROUND(COALESCE(AVG(rating), 0), 1) AS avg FROM feedback");
    return {
        totalEvents: eventsCount.total,
        upcomingEvents: upcoming.total,
        totalRegistrations: registrations.total,
        totalStudents: students.total,
        totalAnnouncements: announcements.total,
        totalFeedback: feedbackCount.total,
        averageRating: avgRating.avg
    };
}

// ---------- date-aware event lookup ----------

const MONTHS = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8,
    september: 9, october: 10, november: 11, december: 12,
    jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12
};
const MONTH_NAMES = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function parseDateIntent(text) {
    const t = normalize(text);
    let m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/);
    if (m) return { day: parseInt(m[1], 10), month: MONTHS[m[2]], label: `${m[1]} ${MONTH_NAMES[MONTHS[m[2]]]}` };

    m = t.match(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
    if (m) return { day: parseInt(m[2], 10), month: MONTHS[m[1]], label: `${m[2]} ${MONTH_NAMES[MONTHS[m[1]]]}` };

    m = t.match(/\b(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.]\d{2,4})?\b/);
    if (m) {
        const day = parseInt(m[1], 10);
        const month = parseInt(m[2], 10);
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            return { day, month, label: `${day} ${MONTH_NAMES[month]}` };
        }
    }

    // Month only (skip "may" to avoid matching the common verb).
    m = t.match(/\b(january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b/);
    if (m) return { day: null, month: MONTHS[m[1]], label: MONTH_NAMES[MONTHS[m[1]]] };

    return null;
}

async function answerEventsByDate(text, session) {
    const d = parseDateIntent(text);
    if (!d) return null;

    let sql = `
        SELECT e.event_id, e.event_name, e.category, e.description,
               DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date, e.event_time,
               e.venue, e.organizer,
               DATE_FORMAT(e.registration_deadline, '%Y-%m-%d') AS registration_deadline,
               e.max_participants, e.image, e.status,
               (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.event_id AND r.status != 'Cancelled') AS registered_count
        FROM events e WHERE 1=1`;
    const params = [];
    if (d.month) { sql += " AND MONTH(e.event_date) = ?"; params.push(d.month); }
    if (d.day) { sql += " AND DAY(e.event_date) = ?"; params.push(d.day); }
    sql += " ORDER BY e.event_date ASC LIMIT 10";

    const [rows] = await pool.query(sql, params);

    if (!rows.length) {
        return {
            action: "CHAT",
            reply: `I couldn't find any event ${d.day ? "on" : "in"} **${d.label}** in the current Event Management System. I won't invent one — please check the **Events** page for the latest listings.`,
            suggestions: ["Show upcoming events", "What events are available?", "Latest announcements"]
        };
    }

    session.lastEvents = rows.map(e => ({ event_id: e.event_id, event_name: e.event_name }));
    const list = rows.slice(0, 6).map(formatEventRow).join("\n\n");
    return {
        action: "CHAT",
        reply: `Here ${rows.length === 1 ? "is the event" : "are the events"} ${d.day ? "on" : "in"} **${d.label}** at PBR VITS:\n\n${list}`,
        suggestions: ["Tell me more about the first event", "How do I register?", "Show upcoming events"],
        data: { events: rows.slice(0, 6) }
    };
}

// ---------- intent helpers ----------

const EVENT_WORDS = /event|events|symposium|hackathon|workshop|seminar|cultural|technical|sports|fest|competition|tournament|coding|quiz|paper presentation|robo/i;

function detectCategory(lower) {
    if (/\btechnical\b|\bcoding\b|hackathon|symposium|robotic|paper presentation|programming contest/.test(lower)) return "Technical";
    if (/\bcultural\b|\bdance\b|\bmusic\b|\bdrama\b|\bfashion\b|singing/.test(lower)) return "Cultural";
    if (/\bsports?\b|cricket|volleyball|basketball|badminton|athletic|tournament/.test(lower)) return "Sports";
    if (/\bworkshop\b|hands.?on|training session/.test(lower)) return "Workshop";
    if (/\bseminar\b|webinar|expert lecture|guest lecture/.test(lower)) return "Seminar";
    return null;
}

function isListIntent(lower) {
    if (/what events|which events|available events|all events|list.*events|show.*events|events.*(available|list|happening|upcoming|today|this week|this month)/.test(lower)) return true;
    if (/upcoming events|events? (are|is) available|any events?|find events?|search events?/.test(lower)) return true;
    if (EVENT_WORDS.test(lower) && /(what|which|show|list|available|upcoming|all|any|browse|display|see)\b/.test(lower)) return true;
    return false;
}

function isDetailIntent(lower) {
    return /(tell me about|details? (of|about|for)|more (about|on|details)|information (about|on)|what is|when is|where is|who (is|organizes|organises|is organizing)|about)\b/.test(lower);
}

const STOPWORDS = new Set([
    "tell", "me", "about", "detail", "details", "of", "for", "the", "a", "an", "event", "events",
    "show", "what", "which", "is", "are", "when", "where", "who", "organizes", "organises", "organizer",
    "information", "info", "more", "please", "can", "you", "give", "on", "in", "at", "to", "upcoming",
    "available", "college", "pbr", "vits", "this", "that", "it", "and", "do", "i", "my", "there", "any"
]);

function extractKeywords(text) {
    return normalize(text)
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter(w => w.length >= 2 && !STOPWORDS.has(w));
}

function resolveFollowUp(text, session) {
    if (!session || !session.lastEvents || !session.lastEvents.length) return null;
    const lower = normalize(text);
    if (!/(first|1st|second|2nd|third|3rd|fourth|4th|last|that one|this one|that event|the one)/.test(lower)) return null;
    if (!/(event|one|it|that|this|them|those|details?|more)/.test(lower)) return null;

    let index = -1;
    if (/\b(first|1st)\b/.test(lower)) index = 0;
    else if (/\b(second|2nd)\b/.test(lower)) index = 1;
    else if (/\b(third|3rd)\b/.test(lower)) index = 2;
    else if (/\b(fourth|4th)\b/.test(lower)) index = 3;
    else if (/\b(last)\b/.test(lower)) index = session.lastEvents.length - 1;

    if (index < 0 || index >= session.lastEvents.length) return null;
    return session.lastEvents[index];
}

// ---------- answer builders ----------

async function answerEventList(text, session) {
    const lower = normalize(text);
    const category = detectCategory(lower);
    const wantsUpcoming = /upcoming|future|next|happening|this week|this month/.test(lower);

    let events = await queryEvents({ category, upcoming: wantsUpcoming, limit: 10 });
    if (!events.length && category) {
        // fall back to all events in that category even if not upcoming
        events = await queryEvents({ category, limit: 10 });
    }
    if (!events.length && !category) {
        events = await queryEvents({ limit: 10 });
    }

    if (!events.length) {
        return {
            action: "CHAT",
            reply: "I couldn't find any matching events in the current Event Management System. Please check the **Events** page for the latest listings.",
            suggestions: ["Show upcoming events", "Latest announcements", "How does this website work?"]
        };
    }

    session.lastEvents = events.map(e => ({ event_id: e.event_id, event_name: e.event_name }));

    const header = category
        ? `Here are the **${category}** events currently in the PBR VITS Event Management System:`
        : (wantsUpcoming ? "Here are the **upcoming events** at PBR VITS:" : "Here are the **events** currently in the PBR VITS Event Management System:");

    const rows = events.slice(0, 6).map(formatEventRow).join("\n\n");
    return {
        action: "CHAT",
        reply: `${header}\n\n${rows}\n\nAsk me *"Tell me more about the first event"* or *"How do I register?"* for the next step.`,
        suggestions: ["Tell me more about the first event", "How do I register?", "Latest announcements"],
        data: { events: events.slice(0, 6) }
    };
}

async function answerEventDetail(text, session) {
    const lower = normalize(text);
    const category = detectCategory(lower);
    const keywords = extractKeywords(text);

    let events = await findEventsByKeywords(keywords, 5);
    if (!events.length && category) {
        events = await queryEvents({ category, limit: 5 });
    }

    if (!events.length) {
        return {
            action: "CHAT",
            reply: "I couldn't find a matching event in the current Event Management System. I won't guess the details. You can browse the **Events** page for the latest available events.",
            suggestions: ["Show upcoming events", "What events are available?", "Latest announcements"]
        };
    }

    const e = events[0];
    session.lastEvents = events.map(x => ({ event_id: x.event_id, event_name: x.event_name }));

    const reply = `📅 **${e.event_name}**\n\n` +
        `**Category:** ${e.category}\n` +
        `**Date:** ${formatDate(e.event_date)} at ${formatTime(e.event_time)}\n` +
        `**Venue:** ${e.venue}\n` +
        `**Organizer:** ${e.organizer}\n` +
        `**Registration deadline:** ${formatDate(e.registration_deadline)}\n` +
        `**Status:** ${e.status}\n` +
        `**Seats:** ${availableSeats(e)} available out of ${e.max_participants}\n\n` +
        `${e.description}\n\n` +
        `Would you like to register? Head to the **Events** page and open this event.`;

    return {
        action: "CHAT",
        reply,
        suggestions: ["How do I register?", "Show upcoming events", "Latest announcements"],
        data: { event: e }
    };
}

async function answerMyRegistrations(user) {
    if (!user) {
        return {
            action: "LOGIN_REQUIRED",
            reply: "🔒 Your registrations are private — **please log in first** so I can show them. Head to the **Login** page, then ask me again.",
            suggestions: ["Go to login", "What events are available?", "How do I register?"],
            data: { url: "login.html", label: "Open Login" }
        };
    }
    if (user.role === "admin") {
        return {
            action: "OPEN_PAGE",
            reply: "As an administrator, your event participation is managed from the **Admin Registrations** page. Ask me for report statistics instead, e.g. *\"Show event report summary\"*.",
            suggestions: ["Show event report summary", "What events are available?", "Latest announcements"],
            data: { url: "admin-registrations.html", label: "Open Registrations" }
        };
    }

    const regs = await getMyRegistrations(user.id);
    if (!regs.length) {
        return {
            action: "CHAT",
            reply: `You haven't registered for any events yet, ${(user.name || "student").split(" ")[0]}. Explore the **Events** page and register for one that interests you!`,
            suggestions: ["Show upcoming events", "How do I register?", "Latest announcements"],
            data: { url: "events.html", label: "Browse Events" }
        };
    }

    const rows = regs.map(r =>
        `• **${r.event_name}** (${r.category}) — ${formatDate(r.event_date)} at ${formatTime(r.event_time)}\n` +
        `   Venue: ${r.venue} | Registration: ${r.registration_status} | Event: ${r.event_status}`
    ).join("\n\n");

    return {
        action: "OPEN_PAGE",
        reply: `✅ Here are your registered events, ${(user.name || "student").split(" ")[0]}:\n\n${rows}\n\nYou can manage them on the **My Events** page.`,
        suggestions: ["How do I register?", "Show upcoming events", "How do I give feedback?"],
        data: { url: "my-events.html", label: "Open My Events" }
    };
}

async function answerAnnouncements() {
    const list = await getLatestAnnouncements(5);
    if (!list.length) {
        return {
            action: "CHAT",
            reply: "There are no announcements posted right now. Please check the **Announcements** page later.",
            suggestions: ["What events are available?", "How does this website work?"]
        };
    }
    const rows = list.map(a => `📢 **${a.title}**\n   _${a.formatted_date}_\n   ${a.description}`).join("\n\n");
    return {
        action: "CHAT",
        reply: `Here are the latest announcements from PBR VITS:\n\n${rows}`,
        suggestions: ["Show upcoming events", "How do I register?", "How does this website work?"],
        data: { url: "announcements.html", label: "Open Announcements" }
    };
}

function answerRegistrationGuide(user) {
    const guide =
        `Registering for an event is simple:\n\n` +
        `1. **Log in** (or create a student account on the **Register** page).\n` +
        `2. Open the **Events** page and browse or search for an event.\n` +
        `3. Click **View Details** and check the date, venue, and **registration deadline**.\n` +
        `4. Click **Register** — your seat is confirmed instantly if seats are available.\n` +
        `5. Track or cancel your registrations from the **My Events** page.\n\n` +
        (user ? `You're logged in, so you can register right away!` : `You'll need to log in before registering.`);

    return {
        action: "CHAT",
        reply: guide,
        suggestions: ["Show upcoming events", "My registrations", "How do I give feedback?"],
        data: { url: "events.html", label: "Browse Events" }
    };
}

function answerFeedbackGuide(user) {
    const reply =
        `**Feedback** lets you rate and review events you participated in:\n\n` +
        `1. Log in as a student.\n` +
        `2. Open the **Submit Feedback** page (linked from your dashboard or an event).\n` +
        `3. Choose the event, give a rating from **1 to 5 stars**, and write your comments.\n` +
        `4. Submit — your feedback helps the organizers improve future events.\n\n` +
        `Administrators can review all feedback from the **Admin Feedback** page.`;
    return {
        action: "CHAT",
        reply,
        suggestions: ["My registrations", "What events are available?", "How does this website work?"],
        data: { url: user ? "submit-feedback.html" : "login.html", label: user ? "Submit Feedback" : "Login to Submit" }
    };
}

async function answerReports(user) {
    if (!user || user.role !== "admin") {
        return {
            action: "CHAT",
            reply: "Reports and analytics are available to **administrators** only. If you're an admin, please log in to access the **Reports** page.",
            suggestions: ["What events are available?", "How does this website work?"]
        };
    }
    const stats = await getAdminStats();
    const reply =
        `📊 **PBR VITS Event Management Report Summary**\n\n` +
        `• Total events: **${stats.totalEvents}**\n` +
        `• Upcoming events: **${stats.upcomingEvents}**\n` +
        `• Total registrations: **${stats.totalRegistrations}**\n` +
        `• Registered students: **${stats.totalStudents}**\n` +
        `• Announcements: **${stats.totalAnnouncements}**\n` +
        `• Feedback entries: **${stats.totalFeedback}**\n` +
        `• Average event rating: **${stats.averageRating} / 5**\n\n` +
        `See detailed analytics on the **Reports** page.`;
    return {
        action: "OPEN_PAGE",
        reply,
        suggestions: ["Show upcoming events", "Latest announcements"],
        data: { url: "admin-reports.html", label: "Open Reports" }
    };
}

function answerHowItWorks() {
    const reply =
        `**PBR VITS College Event Management System** is the central portal for campus events. Here's how it works:\n\n` +
        `• **Students** — register/login, browse and search **Events**, register with instant seat confirmation, track them in **My Events**, read **Announcements**, and submit **Feedback**.\n` +
        `• **Administrators** — manage events (create/edit/delete), manage announcements, view participant rosters and registrations, and access **Reports** & analytics.\n` +
        `• **Events** cover Technical, Cultural, Sports, Workshop, Seminar, and Other categories.\n\n` +
        `Ask me about available events, how to register, announcements, or your own registrations!`;
    return {
        action: "CHAT",
        reply,
        suggestions: ["What events are available?", "How do I register?", "Latest announcements"]
    };
}

function answerAuthHelp() {
    const reply =
        `Here's how authentication works on this portal:\n\n` +
        `• **Register** — new students create an account with their name, email, phone, department, and year.\n` +
        `• **Login** — students and administrators sign in with email and password (secure JWT sessions).\n` +
        `• **Roles** — *students* can register for events, give feedback, and manage their profile; *administrators* can manage events, announcements, registrations, and reports.\n` +
        `• **Logout** — use the user menu in the top navigation.\n\n` +
        `I will never ask for or reveal passwords or tokens.`;
    return {
        action: "CHAT",
        reply,
        suggestions: ["How do I register?", "What events are available?", "How does this website work?"],
        data: { url: "login.html", label: "Open Login" }
    };
}

// ---------- AI project context ----------

async function buildProjectContext(user) {
    try {
        const [events, announcements] = await Promise.all([
            queryEvents({ upcoming: false, limit: 10 }),
            getLatestAnnouncements(5)
        ]);

        const eventLines = events.map(e =>
            `- ${e.event_name} [${e.category}] on ${formatDate(e.event_date)} at ${formatTime(e.event_time)}; venue: ${e.venue}; organizer: ${e.organizer}; status: ${e.status}; seats left: ${availableSeats(e)}/${e.max_participants}; registration deadline: ${formatDate(e.registration_deadline)}`
        ).join("\n");

        const annLines = announcements.map(a => `- ${a.title} (${a.formatted_date}): ${a.description}`).join("\n");

        return `PROJECT: PBR VITS College Event Management System (a college event portal with students and administrators)\n` +
            `CURRENT EVENTS (live from the database):\n${eventLines || "- none"}\n` +
            `CURRENT ANNOUNCEMENTS (live from the database):\n${annLines || "- none"}\n` +
            `CURRENT USER: ${user ? user.name : "Guest (not logged in)"}\n` +
            `USER ROLE: ${user ? user.role : "guest"}`;
    } catch (err) {
        console.warn("[EventChatbot] Could not build project context:", err.message);
        return null;
    }
}

function isProjectish(text) {
    const lower = normalize(text);
    return EVENT_WORDS.test(lower) ||
        /(register|registration|announcement|feedback|report|admin|student|login|logout|portal|website|college|campus|pbr|vits|my events|profile)/.test(lower);
}

// ---------- main entry ----------

async function processMessage({ message, history = [], sessionId, user }) {
    const text = String(message || "").trim();
    if (!text) {
        return {
            action: "CHAT",
            reply: "Hi, I'm the **PBR VITS AI Assistant** 👋 — ask me about events, registration, announcements, feedback, or any general question!",
            suggestions: ["Show upcoming events", "How do I register?", "What is Java?"]
        };
    }

    // 1) Security & privacy guards (always deterministic, never sent to AI).
    if (isSecuritySensitive(text)) return SECURITY_REFUSAL;
    if (isPrivacyViolation(text)) return PRIVACY_REFUSAL;

    const lower = normalize(text);
    pruneSessions();
    const session = sessionId ? getSession(sessionId) : { history: [], lastEvents: [], at: Date.now() };

    // Merge client-provided history into memory if richer.
    if (Array.isArray(history) && history.length > session.history.length) {
        session.history = history.slice(-MAX_HISTORY);
    }

    try {
        // 2) Follow-up references ("tell me more about the first one").
        const followUp = resolveFollowUp(text, session);
        if (followUp) {
            const detail = await getEventById(followUp.event_id);
            if (detail) {
                return await answerEventDetail(`${detail.event_name}`, session);
            }
        }

        // 3) My registrations.
        if (/my\s*(events|registrations?)|registered events?|show my registrations?|which events? (have|did) i|my registration status/.test(lower)) {
            return await answerMyRegistrations(user);
        }

        // 4) Announcements.
        if (/announcement|notice|latest news|new notice|campus notice|notification/.test(lower)) {
            return await answerAnnouncements();
        }

        // 5) Reports (admin).
        if (/\breport|analytics|statistics|dashboard stats|summary of events/.test(lower)) {
            return await answerReports(user);
        }

        // 6) Registration guidance.
        if (/(how|steps|guide|process|procedure|help).*(register|registration|sign up|enroll)|register for|how do i register|registration process|how to register/.test(lower)) {
            return answerRegistrationGuide(user);
        }

        // 7) Feedback guidance.
        if (/feedback|review|rating|rate an event|give feedback|submit feedback/.test(lower)) {
            return answerFeedbackGuide(user);
        }

        // 8) Authentication / roles.
        if (/\b(login|log in|sign in|signin|logout|log out|register account|create account|password|roles?|student access|admin access)\b/.test(lower) && !EVENT_WORDS.test(lower)) {
            return answerAuthHelp();
        }

        // 9) How the website works.
        if (/(how does (this|the) (website|system|portal|project|event management).*(work|function)|what is this (website|system|project|portal)|about (this|the) (website|system|project|portal)|tell me about (this|the) (website|system|project))/.test(lower)) {
            return answerHowItWorks();
        }

        // 9b) Date-specific event query ("What is the event on 25 December?").
        if (EVENT_WORDS.test(lower)) {
            const dateAnswer = await answerEventsByDate(text, session);
            if (dateAnswer) return dateAnswer;
        }

        // 10) Event detail (specific event / about).
        if (EVENT_WORDS.test(lower) && isDetailIntent(lower) && !isListIntent(lower)) {
            return await answerEventDetail(text, session);
        }

        // 11) Event list / search.
        if (isListIntent(lower) || (EVENT_WORDS.test(lower) && /\b(events?|symposium|hackathon|workshop|seminar|fest|competition|tournament)\b/.test(lower) && /(show|list|what|which|available|upcoming|any|browse)/.test(lower))) {
            return await answerEventList(text, session);
        }

        // 12) General / mixed question → existing general AI engine.
        const dbContext = isProjectish(text) ? await buildProjectContext(user) : null;
        const gen = await ai.generateReply({ message: text, history: session.history, dbContext });
        const reply = (gen && gen.reply) || "I'm not sure how to help with that yet — try asking about events, registration, or a general question.";

        const suggestions = (gen && gen.suggestions) || ["Show upcoming events", "How do I register?", "What is Java?"];

        // Maintain short-term memory.
        session.history.push({ role: "user", content: text });
        session.history.push({ role: "assistant", content: reply });
        if (session.history.length > MAX_HISTORY * 2) {
            session.history = session.history.slice(-MAX_HISTORY * 2);
        }

        return {
            action: "CHAT",
            reply,
            suggestions,
            source: (gen && gen.source) || "ai",
            sources: (gen && gen.sources) || []
        };
    } catch (err) {
        console.error("[EventChatbot] processMessage error:", err);
        // Friendly, non-crashing degradation.
        if (/database|ECONNREFUSED|ER_|pool|connect/i.test(err.message || "")) {
            return {
                action: "CHAT",
                reply: "I couldn't retrieve the latest event information right now. Please try again in a moment — the rest of the website still works normally.",
                suggestions: ["What events are available?", "Latest announcements"]
            };
        }
        return {
            action: "CHAT",
            reply: "I'm unable to connect to the AI service right now. You can still use the Event Management System normally.",
            suggestions: ["What events are available?", "How do I register?"]
        };
    }
}

const QUICK_PROMPTS = [
    "Show upcoming events",
    "How do I register?",
    "What events are available?",
    "Latest announcements",
    "My registrations",
    "How does this website work?"
];

module.exports = {
    processMessage,
    QUICK_PROMPTS,
    _clearSessions: () => { sessions.clear(); }
};
