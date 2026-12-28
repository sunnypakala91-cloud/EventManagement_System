const tourism = require("../services/tourismService");

// =========================================================
// TOURISM CONTROLLER
// Exposes AI-friendly tourism endpoints (recommendation,
// comparison, budgeting, trip planning) that reuse the same
// safe, read-only data services as the assistant.
// =========================================================

// GET /api/tourism/destinations
async function listDestinations(req, res) {
    try {
        const data = await tourism.getDestinations();
        res.json({ success: true, count: data.length, data });
    } catch (err) {
        res.status(500).json({ success: false, message: "Failed to fetch destinations." });
    }
}

// GET /api/tourism/hotels?location=&maxPrice=&minRating=
async function listHotels(req, res) {
    try {
        const { location, maxPrice, minRating } = req.query;
        const data = await tourism.getHotels({
            location,
            maxPrice: maxPrice ? Number(maxPrice) : undefined,
            minRating: minRating ? Number(minRating) : undefined
        });
        res.json({ success: true, count: data.length, data });
    } catch (err) {
        res.status(500).json({ success: false, message: "Failed to fetch hotels." });
    }
}

// GET /api/tourism/packages?destination=&maxPrice=
async function listPackages(req, res) {
    try {
        const { destination, maxPrice } = req.query;
        const data = await tourism.getPackages({
            destination,
            maxPrice: maxPrice ? Number(maxPrice) : undefined
        });
        res.json({ success: true, count: data.length, data });
    } catch (err) {
        res.status(500).json({ success: false, message: "Failed to fetch packages." });
    }
}

// GET /api/tourism/recommend?q=peaceful hill station
async function recommend(req, res) {
    try {
        const q = req.query.q || req.query.query || "";
        const destinations = await tourism.getDestinations();
        const ranked = tourism.buildRecommendation(destinations, q);
        res.json({ success: true, query: q, recommendations: ranked.slice(0, 5) });
    } catch (err) {
        res.status(500).json({ success: false, message: "Recommendation service unavailable." });
    }
}

// GET /api/tourism/budget?destination=Goa&days=3&people=2
async function budget(req, res) {
    try {
        const { destination, days, people } = req.query;
        const estimate = await tourism.estimateBudget({
            destinationName: destination,
            days: days ? Number(days) : 3,
            people: people ? Number(people) : 1
        });
        res.json({ success: true, estimate });
    } catch (err) {
        res.status(500).json({ success: false, message: "Budget service unavailable." });
    }
}

// GET /api/tourism/compare?a=Goa&b=Ooty
async function compare(req, res) {
    try {
        const { a, b } = req.query;
        if (!a || !b) {
            return res.status(400).json({ success: false, message: "Provide two destinations via ?a= & b=" });
        }
        const all = await tourism.getDestinations();
        const pick = [a, b].map(name => all.find(d => d.name.toLowerCase() === name.toLowerCase())).filter(Boolean);
        res.json({ success: true, comparison: pick });
    } catch (err) {
        res.status(500).json({ success: false, message: "Comparison service unavailable." });
    }
}

module.exports = {
    listDestinations,
    listHotels,
    listPackages,
    recommend,
    budget,
    compare
};