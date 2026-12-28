const express = require("express");
const router = express.Router();
const db = require("../db");

// Geocoordinate registry for destinations and points of interest
const GEO_REGISTRY = {
    // Destinations
    "tirupati": { lat: 13.6288, lng: 79.4192, zoom: 12 },
    "goa": { lat: 15.2993, lng: 74.1240, zoom: 11 },
    "ooty": { lat: 11.4102, lng: 76.6950, zoom: 12 },
    "kerala": { lat: 9.9312, lng: 76.2673, zoom: 11 },
    "manali": { lat: 32.2432, lng: 77.1892, zoom: 12 },
    "jaipur": { lat: 26.9124, lng: 75.7873, zoom: 12 },

    // Places / Attractions
    "sri venkateswara temple": { lat: 13.6833, lng: 79.3472 },
    "baga beach": { lat: 15.5553, lng: 73.7517 },
    "ooty botanical garden": { lat: 11.4168, lng: 76.7118 },

    // Hotels
    "tirupati grand hotel": { lat: 13.6320, lng: 79.4220 },
    "goa beach resort": { lat: 15.5520, lng: 73.7550 },
    "ooty hill view hotel": { lat: 11.4130, lng: 76.6990 }
};

function resolveCoords(name, fallbackLocation = "") {
    const clean = (name || "").toLowerCase().trim();
    if (GEO_REGISTRY[clean]) return GEO_REGISTRY[clean];

    for (const key of Object.keys(GEO_REGISTRY)) {
        if (clean.includes(key) || key.includes(clean)) {
            return GEO_REGISTRY[key];
        }
    }

    const locClean = (fallbackLocation || "").toLowerCase().trim();
    if (GEO_REGISTRY[locClean]) return GEO_REGISTRY[locClean];
    for (const key of Object.keys(GEO_REGISTRY)) {
        if (locClean.includes(key)) {
            return GEO_REGISTRY[key];
        }
    }

    // Default to central India if unknown
    return { lat: 20.5937, lng: 78.9629, zoom: 5 };
}

// GET /api/map/destinations
// Returns comprehensive map markers categorized by type
router.get("/destinations", async (req, res) => {
    try {
        const [destinations] = await db.query("SELECT * FROM destinations ORDER BY id ASC");
        const [hotels] = await db.query("SELECT * FROM hotels ORDER BY id ASC");
        const [places] = await db.query(`
            SELECT p.*, d.name AS destination_name 
            FROM places p 
            LEFT JOIN destinations d ON p.destination_id = d.id 
            ORDER BY p.id ASC
        `);
        const [packages] = await db.query("SELECT * FROM packages ORDER BY id ASC");

        // Format markers
        const markers = [];

        destinations.forEach(d => {
            const coords = resolveCoords(d.name, d.state);
            markers.push({
                id: d.id,
                type: "destination",
                category: "Destinations",
                name: d.name,
                location: `${d.state || ""}, ${d.country || "India"}`,
                description: d.description,
                image_url: d.image_url,
                lat: coords.lat,
                lng: coords.lng,
                link: `destination.html?id=${d.id}`
            });
        });

        hotels.forEach(h => {
            const coords = resolveCoords(h.name, h.location);
            markers.push({
                id: h.id,
                type: "hotel",
                category: "Hotels",
                name: h.name,
                location: h.location,
                description: h.description,
                price: h.price_per_night,
                rating: h.rating,
                image_url: h.image_url,
                lat: coords.lat + 0.004, // slight visual offset
                lng: coords.lng + 0.003,
                link: `hotels.html?search=${encodeURIComponent(h.name)}`
            });
        });

        places.forEach(p => {
            const coords = resolveCoords(p.name, p.destination_name);
            markers.push({
                id: p.id,
                type: "place",
                category: "Tourist Places",
                name: p.name,
                destination: p.destination_name,
                description: p.description,
                entry_fee: p.entry_fee,
                opening_time: p.opening_time,
                closing_time: p.closing_time,
                image_url: p.image_url,
                lat: coords.lat - 0.003,
                lng: coords.lng + 0.004,
                link: `destination.html?id=${p.destination_id}`
            });
        });

        packages.forEach(pkg => {
            const coords = resolveCoords(pkg.destination);
            markers.push({
                id: pkg.id,
                type: "package",
                category: "Packages",
                name: pkg.name,
                destination: pkg.destination,
                duration: pkg.duration,
                price: pkg.price,
                description: pkg.description,
                image_url: pkg.image_url,
                lat: coords.lat - 0.005,
                lng: coords.lng - 0.005,
                link: `booking.html?package=${pkg.id}`
            });
        });

        res.json({
            success: true,
            count: markers.length,
            markers
        });
    } catch (error) {
        console.error("Map data error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to load map data",
            error: error.message
        });
    }
});

module.exports = router;
