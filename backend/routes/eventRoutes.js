const express = require("express");
const router = express.Router();
const eventController = require("../controllers/eventController");
const { verifyToken, optionalToken, requireRole } = require("../middleware/auth");

// Public (with optional user context for registration indicators)
router.get("/", optionalToken, eventController.getEvents);
router.get("/:id", optionalToken, eventController.getEventById);

// Admin-only endpoints
router.post("/", verifyToken, requireRole("admin"), eventController.createEvent);
router.put("/:id", verifyToken, requireRole("admin"), eventController.updateEvent);
router.delete("/:id", verifyToken, requireRole("admin"), eventController.deleteEvent);

module.exports = router;
