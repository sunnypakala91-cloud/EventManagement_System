const express = require("express");
const router = express.Router();
const attendanceController = require("../controllers/attendanceController");
const { verifyToken, requireRole } = require("../middleware/auth");

// ------------------------------------------------------------------
// Organizer / admin endpoints (protected, admin role enforced)
// ------------------------------------------------------------------

// Events available for the scanner (admin authorized)
router.get("/events", verifyToken, requireRole("admin"), attendanceController.getScannerEvents);

// Verify a scanned QR pass and record attendance for the selected event
router.post("/verify-qr", verifyToken, requireRole("admin"), attendanceController.verifyQr);

// Manual check-in fallback when no camera is available
router.post("/manual-checkin", verifyToken, requireRole("admin"), attendanceController.manualCheckin);

// Attendance roster + statistics for a specific event
router.get("/events/:eventId", verifyToken, requireRole("admin"), attendanceController.getEventAttendance);
router.get("/events/:eventId/summary", verifyToken, requireRole("admin"), attendanceController.getEventSummary);
router.get("/events/:eventId/search", verifyToken, requireRole("admin"), attendanceController.searchEventAttendees);
router.get("/events/:eventId/export", verifyToken, requireRole("admin"), attendanceController.exportAttendanceCsv);

module.exports = router;