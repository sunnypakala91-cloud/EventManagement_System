const db = require("../db");

// =========================================================
// TOURISM SERVICE
// Safe, read-only database access layer used by the AI
// assistant. Always uses parameterized queries — the AI can
// NEVER execute arbitrary SQL from user input.
// =========================================================

const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");

function fmtTime(t) {
    if (!t) return "06:00";
    return String(t).slice(0, 5);
}

// -------- DESTINATIONS --------

async function getDestinations() {
    const [rows] = await db.query(
        "SELECT * FROM destinations ORDER BY name ASC"
    );
    return rows;
}

async function getDestinationById(id) {
    const [rows] = await db.query(
        "SELECT * FROM destinations WHERE id = ? LIMIT 1",
        [id]
    );
    if (rows.length === 0) return null;
    const [places] = await db.query(
        "SELECT * FROM places WHERE destination_id = ? ORDER BY name ASC",
        [id]
    );
    return { ...rows[0], places };
}

async function findDestinationByName(name) {
    const [rows] = await db.query(
        "SELECT * FROM destinations WHERE LOWER(name) = LOWER(?) LIMIT 1",
        [name]
    );
    return rows.length ? { ...rows[0] } : null;
}

async function findDestinationLike(keyword) {
    const like = `%${keyword}%`;
    const [rows] = await db.query(
        "SELECT * FROM destinations WHERE LOWER(name) LIKE LOWER(?) OR LOWER(state) LIKE LOWER(?) OR LOWER(description) LIKE LOWER(?) LIMIT 1",
        [like, like, like]
    );
    return rows.length ? { ...rows[0] } : null;
}

// -------- PLACES --------

async function getPlacesForDestination(destinationId) {
    const [rows] = await db.query(
        "SELECT * FROM places WHERE destination_id = ? ORDER BY name ASC",
        [destinationId]
    );
    return rows;
}

// -------- HOTELS --------

async function getHotels({ location, maxPrice, minRating } = {}) {
    const conditions = [];
    const params = [];

    if (location) {
        conditions.push("(LOWER(location) LIKE LOWER(?) OR LOWER(name) LIKE LOWER(?))");
        const like = `%${location}%`;
        params.push(like, like);
    }
    if (maxPrice && !isNaN(maxPrice)) {
        conditions.push("price_per_night <= ?");
        params.push(Number(maxPrice));
    }
    if (minRating && !isNaN(minRating)) {
        conditions.push("rating >= ?");
        params.push(Number(minRating));
    }

    const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
    const [rows] = await db.query(
        `SELECT * FROM hotels ${where} ORDER BY rating DESC, price_per_night ASC`,
        params
    );
    return rows;
}

async function findHotelByName(name) {
    const [rows] = await db.query(
        "SELECT * FROM hotels WHERE LOWER(name) LIKE LOWER(?) LIMIT 1",
        [`%${name}%`]
    );
    return rows.length ? rows[0] : null;
}

// -------- PACKAGES --------

async function getPackages({ destination, maxPrice } = {}) {
    const conditions = [];
    const params = [];

    if (destination) {
        conditions.push("(LOWER(destination) LIKE LOWER(?) OR LOWER(name) LIKE LOWER(?))");
        const like = `%${destination}%`;
        params.push(like, like);
    }
    if (maxPrice && !isNaN(maxPrice)) {
        conditions.push("price <= ?");
        params.push(Number(maxPrice));
    }

    const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
    const [rows] = await db.query(
        `SELECT * FROM packages ${where} ORDER BY price ASC`,
        params
    );
    return rows;
}

async function getPackageById(id) {
    const [rows] = await db.query(
        "SELECT * FROM packages WHERE id = ? LIMIT 1",
        [id]
    );
    return rows.length ? rows[0] : null;
}

// -------- BOOKINGS (user scoped) --------

async function getUserBookings(userId) {
    const [rows] = await db.query(
        `SELECT
            b.id, b.package_id, b.hotel_id, b.booking_date, b.travel_date,
            b.number_of_people, b.total_amount, b.status,
            p.name AS package_name, p.destination AS package_destination, p.duration AS package_duration,
            h.name AS hotel_name, h.location AS hotel_location
         FROM bookings b
         LEFT JOIN packages p ON b.package_id = p.id
         LEFT JOIN hotels h ON b.hotel_id = h.id
         WHERE b.user_id = ?
         ORDER BY b.id DESC`,
        [userId]
    );
    return rows;
}

async function countUserBookings(userId) {
    const [rows] = await db.query(
        "SELECT COUNT(*) AS total FROM bookings WHERE user_id = ?",
        [userId]
    );
    return rows[0].total;
}

// -------- FAQ --------

async function getFaqs() {
    const [rows] = await db.query("SELECT * FROM chatbot_faq");
    return rows;
}

async function findFaq(query) {
    const faqs = await getFaqs();
    const lower = query.toLowerCase();
    for (const faq of faqs) {
        const keywords = (faq.keywords || "").toLowerCase().split(",").map(k => k.trim()).filter(Boolean);
        const question = (faq.question || "").toLowerCase();
        const keywordMatch = keywords.some(k => k && lower.includes(k));
        const questionMatch = question && (lower.includes(question) || question.includes(lower));
        if (keywordMatch || questionMatch) {
            return faq;
        }
    }
    return null;
}

// -------- SEASON / BEST TIME knowledge (local, offline) --------

const SEASON_GUIDE = [
    { dest: "goa", best: "November to February", note: "cool pleasant beach weather & vibrant nightlife" },
    { dest: "ooty", best: "October to June", note: "refreshing hill breeze, tea plantation blooms, and pleasant sightseeing" },
    { dest: "tirupati", best: "September to March", note: "comfortable spiritual pilgrimage weather avoiding peak summer heat" }
];

function getSeasonGuide(destinationName) {
    const key = (destinationName || "").toLowerCase();
    const match = SEASON_GUIDE.find(s => key.includes(s.dest));
    if (match) {
        return `The best time to visit **${destinationName}** is **${match.best}** — ${match.note}.`;
    }
    return `Generally, the best time to visit **${destinationName || "most destinations"}** in India is between **October and March**, when the weather is pleasant for sightseeing. For precise forecasts I would need a live weather provider, but I can help you plan around the ideal season.`;
}

// -------- RECOMMENDATIONS --------

function buildRecommendation(destinations, preferencesText = "") {
    const prefs = (preferencesText || "").toLowerCase();
    const keywords = ["beach", "hill", "mountain", "temple", "spiritual", "pilgrim",
        "adventure", "heritage", "nature", "weekend", "honeymoon", "family", "budget", "serene", "peaceful"];

    const scored = destinations.map(d => {
        const haystack = `${d.name} ${d.state || ""} ${d.description || ""}`.toLowerCase();
        let score = 0;
        const matches = [];
        for (const k of keywords) {
            if (prefs.includes(k) && haystack.includes(k)) {
                score += 2;
                matches.push(k);
            }
        }
        // name/state matches boost strongly
        if (prefs.includes("beach") && haystack.includes("beach")) score += 2;
        if ((prefs.includes("hill") || prefs.includes("mountain") || prefs.includes("peaceful") || prefs.includes("serene")) && haystack.includes("hill")) score += 2;
        if ((prefs.includes("temple") || prefs.includes("spiritual") || prefs.includes("pilgrim")) && haystack.includes("temple")) score += 2;
        if (prefs.includes("nature")) score += 1;
        return { d, score };
    });

    return scored.sort((a, b) => b.score - a.score);
}

// -------- BUDGET ESTIMATION --------

async function estimateBudget({ destinationName, days = 3, people = 1 }) {
    const base = {
        transport: { low: 1500, high: 5000 }, // per person round trip estimate
        food: { low: 400, high: 1000 },       // per person per day
        stay: { low: 1500, high: 4500 },      // per day
        activities: { low: 500, high: 2000 }  // per person
    };

    const dest = destinationName
        ? await findDestinationLike(destinationName) || await findDestinationByName(destinationName)
        : null;

    let stayBase = base.stay;
    if (dest) {
        const hotels = await getHotels({ location: dest.name });
        if (hotels.length) {
            const prices = hotels.map(h => Number(h.price_per_night));
            const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
            stayBase = { low: Math.round(avg * 0.8), high: Math.round(avg * 1.3) };
        }
    }

    const nDays = Math.max(1, parseInt(days, 10) || 1);
    const nPeople = Math.max(1, parseInt(people, 10) || 1);

    const low = (base.transport.low * nPeople) +
        ((base.food.low * nPeople) + stayBase.low) * nDays +
        (base.activities.low * nPeople);
    const high = (base.transport.high * nPeople) +
        ((base.food.high * nPeople) + stayBase.high) * nDays +
        (base.activities.high * nPeople);

    return {
        destinationName: dest ? dest.name : (destinationName || "your trip"),
        days: nDays,
        people: nPeople,
        low: Math.round(low),
        high: Math.round(high),
        breakdown: {
            transport: { low: base.transport.low * nPeople, high: base.transport.high * nPeople },
            food: { low: base.food.low * nPeople * nDays, high: base.food.high * nPeople * nDays },
            stay: { low: stayBase.low * nDays, high: stayBase.high * nDays },
            activities: { low: base.activities.low * nPeople, high: base.activities.high * nPeople }
        }
    };
}

// -------- FORMATTING HELPERS --------

function formatDestinationList(destinations) {
    if (!destinations.length) return "No destinations found in the database yet.";
    return destinations.map(d =>
        `• **${d.name}** (${d.state || "India"}) — ${d.description || "A scenic destination to explore."}`
    ).join("\n");
}

function formatHotelRow(h) {
    return `• **${h.name}** — ${h.location} | ${inr(h.price_per_night)}/night ⭐ ${Number(h.rating || 0).toFixed(1)} (${h.available_rooms || 0} rooms left)`;
}

function formatPackageRow(p) {
    return `• **${p.name}** — ${p.duration || "Flexible duration"}\n  Destination: ${p.destination} | ${inr(p.price)}/person\n  ${p.description || ""}`;
}

function formatBookingRow(b) {
    const statusEmoji = b.status === "confirmed" ? "✅" : b.status === "cancelled" ? "❌" : "⏳";
    return `• **Booking #${b.id}** — ${b.package_name || "Tour Package"} (${b.package_destination || ""})\n  Travel: ${b.travel_date} • ${b.number_of_people} person(s) • ${inr(b.total_amount)} • ${statusEmoji} ${b.status}`;
}

module.exports = {
    getDestinations,
    getDestinationById,
    findDestinationByName,
    findDestinationLike,
    getPlacesForDestination,
    getHotels,
    findHotelByName,
    getPackages,
    getPackageById,
    getUserBookings,
    countUserBookings,
    getFaqs,
    findFaq,
    getSeasonGuide,
    buildRecommendation,
    estimateBudget,
    formatDestinationList,
    formatHotelRow,
    formatPackageRow,
    formatBookingRow,
    inr
};