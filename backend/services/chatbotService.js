const tourism = require("./tourismService");
const ai = require("./aiService");
const { config } = require("../config/aiConfig");

// =========================================================
// CHATBOT SERVICE  ("Sunny AI" intent router)
// Central intent router for the AI assistant.
// Decides whether a message needs a conversational reply,
// a tourism database lookup, a booking action, image/video
// generation, or a general-knowledge answer — and delegates
// to the matching service. General questions fall through to
// aiService (Ollama default), passing real WEBSITE DATA context
// so the LLM never hallucinates database information.
// =========================================================

const ONE_DAY = 1000 * 60 * 60 * 24;
const TTL = Date.now() + ONE_DAY;

let sessions = new Map();
let destinationsCache = { list: [], at: 0 };

async function getDestinationsCached(forceReload = false) {
    if (!forceReload && destinationsCache.list.length && (Date.now() - destinationsCache.at) < 60000) {
        return destinationsCache.list;
    }
    try {
        destinationsCache.list = await tourism.getDestinations();
        destinationsCache.at = Date.now();
    } catch (e) {
        if (!destinationsCache.list.length) throw e;
    }
    return destinationsCache.list;
}

function getSession(sessionId) {
    const id = sessionId || "default";
    if (!sessions.has(id)) {
        sessions.set(id, { history: [], last: { destination: null, hotel: null, package: null }, at: Date.now() });
    }
    const s = sessions.get(id);
    s.at = Date.now();
    return s;
}

function pruneSessions() {
    if (sessions.size > 200) {
        const now = Date.now();
        for (const [k, v] of sessions) {
            if (now - v.at > TTL) sessions.delete(k);
        }
    }
}

// ---------- text helpers ----------

function normalize(text) {
    return String(text || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function extractMoney(text) {
    const rupee = text.match(/[₹rs:\s]*(\d[\d,]*(?:\.\d+)?)\s*(k|k?)\s*(?:inr|rupees)?/i);
    if (!rupee) return null;
    let val = parseFloat(rupee[1].replace(/,/g, ""));
    if (rupee[2] && rupee[2].toLowerCase() === "k") val *= 1000;
    return isNaN(val) ? null : val;
}

function extractBudget(text) {
    const t = normalize(text);
    const m = t.match(/(?:under|below|less than|within|max|around|upto|up to|budget)\s*[₹rs.\s]*(\d[\d,]*(?:\.\d+)?)/);
    if (m) return parseFloat(m[1].replace(/,/g, ""));
    const d = t.match(/[₹]\s*(\d[\d,]*(?:\.\d+)?)/);
    if (d) return parseFloat(d[1].replace(/,/g, ""));
    return null;
}

function extractDays(text) {
    const m = normalize(text).match(/(\d+)\s*[- ]?day/);
    return m ? parseInt(m[1], 10) : null;
}

function extractPeople(text) {
    const m = normalize(text).match(/(\d+)\s*(?:persons?|people|travelers?|travellers?|adults?|guests?)/);
    return m ? parseInt(m[1], 10) : null;
}

function findMentionedDestination(text, destinations) {
    const lower = normalize(text);
    let best = null;
    let bestLen = 0;
    for (const d of destinations) {
        const name = (d.name || "").toLowerCase();
        const state = (d.state || "").toLowerCase();
        if (name && lower.includes(name) && name.length > bestLen) {
            best = d; bestLen = name.length;
        } else if (state && lower.includes(state) && state.length > bestLen) {
            best = d; bestLen = state.length;
        }
    }
    return best;
}

function meaningful(text) {
    const words = text.split(/\s+/).filter(w => w && !["it", "its", "this", "that", "these", "those", "there", "them", "here", "please", "can", "could", "do", "does", "is", "are", "the", "a", "an", "me", "my", "for", "to", "in", "of", "on", "and", "with", "about"].includes(w));
    return words.join(" ");
}

// Compact, real database context handed to the general AI engine so it
// answers website questions from facts (never from imagination).
async function buildDBContext() {
    try {
        const [destRows] = await tourism.getDestinations();
        const hotels = await tourism.getHotels();
        const packages = await tourism.getPackages();

        const dests = destRows.slice(0, 12).map(d => `${d.name} (${d.state || "India"})`).join("; ");
        const packs = packages.slice(0, 12).map(p => `${p.name} -> ${p.destination}, ${p.duration || "N/A"} duration, ${tourism.inr(p.price)}/person`).join(" | ");
        const hotelz = hotels.slice(0, 12).map(h => `${h.name} in ${h.location} ${tourism.inr(h.price_per_night)}/night, rating ${h.rating}`).join(" | ");

        return `Destinations: ${dests}\nPackages: ${packs}\nHotels: ${hotelz}`;
    } catch (e) {
        console.warn("Could not build DB context:", e.message);
        return null;
    }
}

// ---------- intent detection ----------

// Image GENERATION: matches both
//   - "generate / create / make / draw … image/picture/photo …" (verb + noun)
//   - "<subject> image/picture/photo"  shorthand, e.g. "biriyani image",
//     "ooty photo", "futuristic city pic"  (noun at end of the phrase)
//   - "image/picture of <subject>", e.g. "image of biriyani"
// Enhancement phrases are deliberately EXCLUDED so they route to the
// enhance handler instead (check order: enhance runs before generation).
function detectImageGeneration(text) {
    const imageWord = /\b(image|picture|photo|pic|pix|poster|banner|artwork|art|wallpaper|logo|avatar|illustration|cover)\b/i;
    const generationVerb = /\b(generate|create|make|produce|draw|paint|design|render|craft|build|make\s*me|show|give|get|find|need|want)\b/i;
    const imageTail = /\b(image|picture|photo|pic|pix|poster|wallpaper|illustration|artwork|logo|avatar|banner)\s*$/i;
    const imageOf = /\b(image|picture|photo|pic|pix|poster|wallpaper|illustration|artwork)\s+(of|for|showing|with)\b/i;

    if (!imageWord.test(text) && !imageTail.test(text)) return false;
    if (generationVerb.test(text) && imageWord.test(text)) return true;
    if (generationVerb.test(text) && /poster|banner|wallpaper|logo|artwork|illustration|cover/.test(text)) return true;
    if (imageTail.test(text)) return true;
    if (imageOf.test(text)) return true;
    return false;
}

// Image ENHANCEMENT: "enhance/upscale/improve … my image/photo", "remove background", etc.
function detectImageEnhance(text) {
    if (/(enhance|upscale|improve|sharpen|brighten|restore|remove\s*background|edit|colorize|retouch|fix)\s+(my\s+)?(image|photo|pic|picture|old\s?photo)/i.test(text)) return true;
    if (/(remove|erase|delete)\s+(the\s+)?background/i.test(text)) return true;
    if (/\b(enhance|improve|brighten|sharpen|upscale|retouch)\b/i.test(text) && /\b(image|photo|pic|picture)\b/i.test(text)) return true;
    return false;
}

function detectVideoRequest(text) {
    return /(video|storyboard|reel|film|cinematic|promotional\s*video|vlog|animation|clip|short\s*film)/.test(text) &&
        /(create|generate|make|write|build|plot|plan|script|produce|render|craft)/.test(text);
}

// ---------- section answer builders ----------

async function answerDestinations(text, destinations) {
    const mentioned = findMentionedDestination(text, destinations);
    if (mentioned) {
        return await destinationDetail(mentioned);
    }

    if (/(all|top|list|popular|available|show|what|which|best|recommend|suggest).*destination|destination.*?(all|top|list|available|browse)/.test(text) || /places to visit|where (can|should|do) i go|where to go/.test(text)) {
        const list = tourism.formatDestinationList(destinations);
        return {
            reply: `Here are the tourist destinations available:\n\n${list}\n\nAsk me *"Tell me about Goa"* or *"hotels in Ooty"* to dig deeper!`,
            suggestions: destinations.slice(0, 3).map(d => `Tell me about ${d.name}`)
        };
    }
    return null;
}

async function destinationDetail(d) {
    const places = await tourism.getPlacesForDestination(d.id);
    const placesText = places.length
        ? "**Top Attractions:**\n" + places.map(p =>
            `• **${p.name}** — ${p.description || "Scenic attraction."} (Entry: ₹${Number(p.entry_fee || 0) || 0}, Hours: ${tourismInTime(p.opening_time)}–${tourismInTime(p.closing_time)})`).join("\n")
        : "";
    return {
        reply: `📍 **${d.name}** (${d.state || ""}, ${d.country || "India"})\n\n${d.description || ""}\n\n${placesText}\n\nHow would you like to explore ${d.name}?`,
        suggestions: [`Packages for ${d.name}`, `Hotels in ${d.name}`, `Best time to visit ${d.name}`, `Estimate budget for ${d.name}`],
        data: { destination: d }
    };
}

function tourismInTime(t) { return String(t || "06:00").slice(0, 5); }

async function answerHotels(text) {
    const mentioned = await getMostRecentDestination(text);
    const location = mentioned ? mentioned.name : null;
    const budget = extractBudget(text);
    const rating = (text.match(/rating\s*[>=]+\s*([0-4](?:\.\d)?)/i));

    const hotels = await tourism.getHotels({
        location,
        maxPrice: budget,
        minRating: rating ? parseFloat(rating[1]) : null
    });

    if (!hotels.length) {
        const where = location ? ` in **${location}**` : "";
        const how = budget ? ` under ${tourism.inr(budget)}` : "";
        return {
            reply: `I couldn't find hotels${where}${how} right now. Try widening your budget or choosing another location.`,
            suggestions: ["Show all hotels", "Hotels in Tirupati", "Budget hotels under ₹5000", "Top rated resorts"]
        };
    }

    const rows = hotels.slice(0, 8).map(tourism.formatHotelRow).join("\n");
    return {
        reply: `🏨 Here are the best matching hotels${location ? ` in **${location}**` : ""}${budget ? ` under ${tourism.inr(budget)}` : ""}:\n\n${rows}\n\nWant to book a stay or see tour packages that include a hotel?`,
        suggestions: [`Book a hotel`, location ? `Packages for ${location}` : "Explore packages", "Top rated hotels"]
    };
}

async function answerPackages(text) {
    const dest = findMentionedDestination(text, await getDestinationsCached());
    const destination = dest ? dest.name : null;
    const budget = extractBudget(text);

    const packages = await tourism.getPackages({ destination: destination || undefined, maxPrice: budget || undefined });
    if (!packages.length) {
        return {
            reply: `No travel packages found${destination ? ` for **${destination}**` : ""}${budget ? ` under ${tourism.inr(budget)}` : ""}. Please check the Packages page for the latest availability.`,
            suggestions: ["Show all packages", "Budget packages under ₹10,000", "Popular destinations"]
        };
    }

    const rows = packages.slice(0, 8).map(tourism.formatPackageRow).join("\n\n");
    return {
        reply: `🧳 Here are matching travel packages${destination ? ` for **${destination}**` : ""}${budget ? ` under ${tourism.inr(budget)}` : ""}:\n\n${rows}`,
        suggestions: ["How to book a package", "Estimate my budget", "Hotels for this trip"]
    };
}

async function answerMyBookings(user) {
    if (!user) {
        return {
            action: "LOGIN_REQUIRED",
            reply: "🔒 Your bookings are private — **please log in first** so I can show them. Head to the **Login** page and come back to ask again!",
            suggestions: ["Go to login", "How to book a trip", "Explore destinations"]
        };
    }
    const bookings = await tourism.getUserBookings(user.id);
    if (!bookings.length) {
        return {
            reply: `You don't have any bookings yet, ${(user.name || "traveler").split(" ")[0]}! Ready for an adventure? Pick a package and let's plan your trip. 🎒`,
            suggestions: ["Show travel packages", "Recommended destinations", "How to book"]
        };
    }
    const rows = bookings.map(tourism.formatBookingRow).join("\n\n");
    return {
        action: "OPEN_PAGE",
        reply: `✅ Here are your bookings, ${(user.name || "traveler").split(" ")[0]}:\n\n${rows}\n\nYou can manage these anytime on the **Bookings** page.`,
        data: { url: "booking.html", label: "Open My Bookings" },
        suggestions: ["Book another trip", "Show packages", "Explore destinations"]
    };
}

async function answerBookingGuide(text, user) {
    const destinations = await getDestinationsCached();
    const mentioned = findMentionedDestination(text, destinations);
    let packageToBook = null;

    if (mentioned) {
        const packages = await tourism.getPackages({ destination: mentioned.name });
        packageToBook = packages.length === 1 ? packages[0] : (packages.length ? packages[0] : null);
    }

    let prelude = "";
    if (packageToBook) {
        prelude = `I found **${packageToBook.name}** for ${packageToBook.destination} at ${tourism.inr(packageToBook.price)}/person. 🎯\n\n`;
    } else if (mentioned) {
        prelude = `I couldn't find a ready package for **${mentioned.name}** yet, but you can still book a trip manually. Here's how:\n\n`;
    }

    const guide = `1. **Create an account / Login** with your email.\n` +
        `2. Open the **Bookings** page (or press the button below).\n` +
        `3. Choose your **tour package**, pick a **travel date**, and enter the number of **travelers**.\n` +
        `4. Optionally add a **hotel stay** as an add-on.\n` +
        `5. Click **Confirm Booking** — you'll see the live total and track status in **My Bookings**.`;

    const data = packageToBook ? { url: `booking.html?package_id=${packageToBook.id}`, label: "Book This Package" } : { url: "booking.html", label: "Open Booking Page" };

    return {
        action: "OPEN_PAGE",
        reply: `${prelude}Booking is easy 🚀:\n\n${guide}\n\n${user ? "You're logged in, so you can book directly!" : "You'll need to log in to confirm a booking."}`,
        data,
        suggestions: ["View my bookings", "Show travel packages", packageToBook ? `Details of ${packageToBook.name}` : "Recommended destinations"]
    };
}

async function answerBestTime(text) {
    const destinations = await getDestinationsCached();
    const mentioned = findMentionedDestination(text, destinations);
    const name = mentioned ? mentioned.name : (extractDestinationWord(text));
    const guide = tourism.getSeasonGuide(name || "your destination");
    return {
        reply: `🌤️ ${guide}\n\nWant me to suggest packages or a hotel for the trip?`,
        suggestions: name ? [`Packages for ${name}`, `Hotels in ${name}`] : ["Best time to visit Goa", "Best time to visit Ooty", "Best time to visit Tirupati"]
    };
}

function extractDestinationWord(text) {
    const candidates = text.match(/\b([A-Z][a-z]+(?:\s[A-Z][a-z]+)*)\b/g);
    if (!candidates) return null;
    return candidates[candidates.length - 1] || null;
}

async function answerBudget(text) {
    const destinations = await getDestinationsCached();
    const mentioned = findMentionedDestination(text, destinations);
    const days = extractDays(text) || 3;
    const people = extractPeople(text) || 1;
    const budget = await tourism.estimateBudget({ destinationName: mentioned ? mentioned.name : null, days, people });

    return {
        reply: `💰 **Estimated travel budget for ${budget.destinationName}** (${budget.days} day(s), ${budget.people} person(s)):\n\n` +
            `• Transport: ${tourism.inr(budget.breakdown.transport.low)} – ${tourism.inr(budget.breakdown.transport.high)}\n` +
            `• Food: ${tourism.inr(budget.breakdown.food.low)} – ${tourism.inr(budget.breakdown.food.high)}\n` +
            `• Stay: ${tourism.inr(budget.breakdown.stay.low)} – ${tourism.inr(budget.breakdown.stay.high)}\n` +
            `• Activities: ${tourism.inr(budget.breakdown.activities.low)} – ${tourism.inr(budget.breakdown.activities.high)}\n\n` +
            `**Total: ${tourism.inr(budget.low)} – ${tourism.inr(budget.high)}**\n\n_This is a planning estimate, not a quotation._`,
        suggestions: ["Show matching packages", "Hotels for this budget", "Plan my trip"]
    };
}

async function answerTripPlan(text) {
    const destinations = await getDestinationsCached();
    const mentioned = findMentionedDestination(text, destinations);
    const days = extractDays(text) || 3;
    const people = extractPeople(text) || 1;

    let header;
    if (mentioned) {
        header = `🌍 **${days}-day trip plan for ${mentioned.name}** (${people} traveler(s)):\n\n`;
    } else {
        header = `🌍 **Sample ${days}-day trip plan** (${people} traveler(s)):\n\n`;
    }

    const plan = `• **Day 1** — Arrival, check-in at a recommended hotel, leisure & local food tour.\n` +
        `• **Day 2** — Full-day sightseeing: top attractions and photo stops.\n` +
        `• **Day 3** — Cultural / experience day, shopping, sunset point, farewell dinner.\n`;

    return {
        reply: `${header}${plan}\n_I can also estimate the budget, show matching packages, or suggest hotels for this plan._`,
        suggestions: mentioned ? [`Estimate budget for ${mentioned.name}`, `Packages for ${mentioned.name}`, `Hotels in ${mentioned.name}`] : ["Estimate my budget", "Show travel packages", "Recommended destinations"]
    };
}

async function answerCompare(text) {
    const destinations = await getDestinationsCached();
    const mentioned = destinations.filter(d => text.toLowerCase().includes(d.name.toLowerCase()));
    if (mentioned.length < 2) {
        return {
            reply: "Compare mode needs **two destinations**, e.g. *\"Compare Goa and Ooty\"*. Name two destinations I know: " + destinations.map(d => d.name).join(", ") + ".",
            suggestions: ["Compare Goa and Ooty"]
        };
    }
    const rows = mentioned.map(d => `• **${d.name}** — ${d.description || ""}`).join("\n");
    return {
        reply: `⚖️ **Comparison**\n\n${rows}\n\nWant site details, hotels, or package prices for any of these?`,
        suggestions: mentioned.map(d => `Packages for ${d.name}`)
    };
}

async function answerRecommend(text) {
    const destinations = await getDestinationsCached();
    const scored = tourism.buildRecommendation(destinations, text);
    const top = scored.slice(0, 3);
    const lines = top.map(({ d }, i) =>
        `**${i + 1}. ${d.name}** (${d.state || ""})\n   ${d.description || "Great choice!"}${d.name ? "" : ""}`
    ).join("\n\n");

    return {
        reply: `🧭 Based on your preference (*"${text.slice(0, 60)}"*), here are my top picks:\n\n${lines}\n\nWant hotels, packages, or a detailed itinerary for one of these?`,
        suggestions: top.map(({ d }) => `Tell me more about ${d.name}`)
    };
}

async function answerImageGenerate(text) {
    let prompt = text
        .replace(/^(generate|create|make|draw|paint|design|produce|get me)\s*(?:an?|a|the)\s*(image|picture|photo|pix|poster|banner|art|wallpaper|logo|avatar|illustration|artwork|cover)?\s*(of|for|:)?\s*/i, "")
        .replace(/^(an?|a|the)\s+image\s+(of|for|:)?\s*/i, "")
        .replace(/[.!?]+$/g, "")
        .trim();

    if (!prompt || prompt.length < 3) prompt = "Breathtaking scenic landscape";

    return {
        action: "IMAGE_GENERATE",
        prompt,
        reply: `🎨 **Image Studio ready!**\n\nI've opened the image generator with the prompt:\n\n> **"${prompt}"**\n\nPress **Generate** to create it — you can download or regenerate the result. If generation fails, the service likely needs configuration — you'll see a friendly message instead of an error.`,
        suggestions: ["Generate a sunset beach image", "Create a travel poster for Goa", "Generate a fantasy landscape", "Generate Tirupati temple at sunrise"]
    };
}

async function answerImageEnhance() {
    return {
        action: "IMAGE_ENHANCE",
        reply: "🖼️ **Enhance Studio ready!**\n\nUpload an image and I'll improve its quality — brightness, sharpness, contrast, or a 2× upscale. Upload a photo to begin. (Background removal & old-photo restoration need a dedicated AI provider, and I'll tell you if that's the case.)"
    };
}

function stripVideoPrompt(text) {
    let t = String(text || "");
    // remove leading generation phrase up to & including the media noun (+ of/for)
    const stripped = t.replace(/^\s*(?:please\s+)?(?:can\s+you\s+)?(?:generate|create|make|produce|render|write|build|plan|craft|design|get\s+me)\s+(?:an?\s+|a\s+|the\s+)?(?:[\w'’-]+\s+)?(?:video|reel|film|storyboard|vlog|animation|clip|short\s+film|promo)\s*(?:of|for|about)?\s*[:,\-]?\s*/i, "").trim();
    if (stripped) return stripped.replace(/[.!?]+$/g, "").trim();
    // fallback: just drop the leading verb + article
    return t.replace(/^(?:please\s+)?(?:can\s+you\s+)?(?:generate|create|make|produce|render|write|build|plan)\s+(?:an?\s+|a\s+|the\s+)?/i, "").replace(/[.!?]+$/g, "").trim();
}

async function answerVideo(text) {
    const prompt = stripVideoPrompt(text);
    return {
        action: "VIDEO_GENERATE",
        prompt,
        reply: `🎬 **Video Studio ready!**\n\nI've detected a video request. Opening the video generator with the prompt:\n\n> **"${prompt}"**\n\nA real video is only produced when a video provider is configured in backend/.env — otherwise you'll see a clearly-labelled concept/script package, never a fake video.`
    };
}

// ---------- context help ----------

async function getMostRecentDestination(text) {
    if (/hotel|stay|room|resort|accommodation/.test(text)) {
        // heuristic: look for a noun before "hotel" or after "in"
        const destinations = await getDestinationsCached();
        return findMentionedDestination(text, destinations);
    }
    return null;
}

function updateSessionEntities(session, reply, data) {
    if (data && data.destination) session.last.destination = data.destination.name;
    if (data && data.package) session.last.package = data.package.name;
    const replyText = reply || "";
    if (/📍\*\*/i.test(replyText)) {
        const m = replyText.match(/📍\*\*(.*?)\*\*/);
        if (m && m[1]) session.last.destination = m[1];
    }
    session.last.hotelsMentioned = /Hotel|Resort|Stay/.test(replyText);
}

async function buildSuggestionsWeak(text) {
    const t = normalize(text);
    if (/(do you speak|speak hindi|chinese|japanese|spanish|french|german|italian|telugu)/.test(t)) {
        return ["Translate 'thank you' to Hindi", "Translate 'good morning' to Telugu", "What languages do you translate?"];
    }
    return null;
}

// ------------------------------------------------------------------
// MAIN ENTRY
// ------------------------------------------------------------------

async function processMessage({ message, history = [], sessionId, user }) {
    const text = String(message || "").trim();
    if (!text) {
        return { action: "CHAT", reply: "Hi, I'm **Sunny AI** 👋 — please type a message so I know how to help.", suggestions: ["What is Java?", "Write a Java factorial program", "Plan a 3-day trip to Ooty", "Show me available packages"] };
    }
    const lower = normalize(text);
    pruneSessions();
    const session = getSession(sessionId);

    // merge provided history into memory if it's richer
    if (Array.isArray(history) && history.length > session.history.length) {
        session.history = history.slice(-config.session.maxHistory);
    }

    // ---- high-level creative actions first ----
    if (detectImageEnhance(text)) return await answerImageEnhance();
    if (detectImageGeneration(text)) return await answerImageGenerate(text);
    if (detectVideoRequest(text)) return await answerVideo(text);

    // ---- bookings & authentication ----
    if (/my\s*booking|my\s+bookings|check\s+my\s+booking|view\s+my\s+booking|booking\s+status|where\s+is\s+my\s+booking/.test(lower)) {
        const r = await answerMyBookings(user);
        updateSessionEntities(session, r.reply, r.data);
        return r;
    }

    if (/(book|reserv|cancel\s+my\s+booking)/.test(lower) && /(how|steps|help|guide|process|do|i book|confirm|reserve)/.test(lower) || /book\s+(a\s+)?trip|book\s+now|book\s+this|book\s+it|book\s+a\s+hotel|how\s+to\s+book|make\s+a\s+booking|reserve\s+a/.test(lower)) {
        const destinations = await getDestinationsCached();
        const mentioned = findMentionedDestination(text, destinations);
        const sessionDest = session.last.destination;
        const target = mentioned || sessionDest;
        const r = await answerBookingGuide(target ? text + " " + target : text, user);
        updateSessionEntities(session, r.reply, r.data);
        return r;
    }

    // ---- tourism intents ----
    if (/best\s*time|weather|season|when\s+to\s+visit|climate|rainy|monsoon|summer\s+heat/.test(lower)) {
        const r = await answerBestTime(text);
        updateSessionEntities(session, r.reply);
        return r;
    }

    if (/budget|cost\s*(estimate|estimation)?|how\s+much\s+(will|does|should)|estimate\s+.*trip|spend|expenses|expenditure|money/.test(lower) && !/hotel|package|price/.test(lower)) {
        const r = await answerBudget(text);
        updateSessionEntities(session, r.reply);
        return r;
    }

    if (/plan\s+my|plan\s+(a|an|the)|itinerar|make\s+a\s+plan|trip\s+plan|plan\s+a\s+.*trip|day\s+trip|weekend\s+trip/.test(lower)) {
        const r = await answerTripPlan(text);
        updateSessionEntities(session, r.reply);
        return r;
    }

    if (/compare|vs\b|versus|difference\s+between/.test(lower)) {
        const r = await answerCompare(text);
        updateSessionEntities(session, r.reply);
        return r;
    }

    if (/(recommend|suggest|best\s+destination|which\s+destination|good\s+(place|destination)|hill\s+station|beach\s+trip|where\s+should\s+i\s+go|top\s+pick)/.test(lower)) {
        const r = await answerRecommend(text);
        updateSessionEntities(session, r.reply);
        return r;
    }

    // hotels
    if (/(hotel|resort|stay|accommodation|room|night\s+stay|where\s+to\s+stay)/.test(lower)) {
        const r = await answerHotels(text);
        updateSessionEntities(session, r.reply);
        return r;
    }

    // packages
    if (/(package|tour|holiday|available\s+trips|browse\s+trips|cheap\s+trip|vacation\s+deal|packages\s+under)/.test(lower)) {
        const r = await answerPackages(text);
        updateSessionEntities(session, r.reply);
        return r;
    }

    // destinations (most general tourism)
    const destinations = await getDestinationsCached();
    const mentionedDest = findMentionedDestination(text, destinations);
    if (mentionedDest || /destination|places?\s+to\s+visit|where\s+(can|should|do)\s+i\s+go|tourist\s+spots?|top\s+destinat/.test(lower)) {
        const r = await answerDestinations(text, destinations);
        if (r) { updateSessionEntities(session, r.reply, r.data); return r; }
    }

    // FAQ database lookup
    try {
        const faq = await tourism.findFaq(text);
        if (faq) {
            const r = { reply: faq.answer, suggestions: ["Explore destinations", "Show packages", "Find hotels"] };
            updateSessionEntities(session, r.reply);
            return r;
        }
    } catch (e) {
        console.warn("FAQ lookup failed:", e.message);
    }

    // ---- general AI / knowledge (Sunny AI) ----
    const weakSuggest = await buildSuggestionsWeak(text);
    const tourismish = /tour|trip|packag|hotel|destin|stay|travel|book|itinerar|price|cost|place|city|holiday|vacation/.test(lower);
    const dbContext = tourismish ? await buildDBContext() : null;
    const gen = await ai.generateReply({ message: text, history: session.history, dbContext });
    const reply = gen.reply || "I'm not sure how to help with that yet — try a travel question, a coding question, or a general-knowledge question!";

    const suggestions = gen.suggestions || [
        "What is Java?",
        "Write a Java factorial program",
        "Explain machine learning",
        "Plan a 3-day trip to Ooty"
    ];

    const r = { action: "CHAT", reply, suggestions: weakSuggest || suggestions };
    session.history.push({ role: "user", content: text });
    session.history.push({ role: "assistant", content: reply });
    if (session.history.length > config.session.maxHistory * 2) {
        session.history = session.history.slice(-config.session.maxHistory * 2);
    }
    return r;
}

module.exports = {
    processMessage,
    getSession,
    detectImageGeneration,
    detectImageEnhance,
    detectVideoRequest,
    answerImageGenerate,
    answerVideo,
    _clearSessions: () => { sessions.clear(); }
};