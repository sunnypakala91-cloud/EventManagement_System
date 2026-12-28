const express = require("express");
const router = express.Router();
const tourismController = require("../controllers/tourismController");

// =========================================================
// AI-FRIENDLY TOURISM ROUTES
// Reuses the same safe read-only services as the assistant.
// =========================================================

// GET /api/tourism/destinations
router.get("/destinations", tourismController.listDestinations);

// GET /api/tourism/hotels?location=&maxPrice=&minRating=
router.get("/hotels", tourismController.listHotels);

// GET /api/tourism/packages?destination=&maxPrice=
router.get("/packages", tourismController.listPackages);

// GET /api/tourism/recommend?q=peaceful hill station
router.get("/recommend", tourismController.recommend);

// GET /api/tourism/budget?destination=Goa&days=3&people=2
router.get("/budget", tourismController.budget);

// GET /api/tourism/compare?a=Goa&b=Ooty
router.get("/compare", tourismController.compare);

module.exports = router;