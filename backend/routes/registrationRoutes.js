const express = require("express");
const router = express.Router();
const registrationController = require("../controllers/registrationController");
const attendanceController = require("../controllers/attendanceController");
const { verifyToken, requireRole } = require("../middleware/auth");

// Student endpoints
router.post("/:eventId", verifyToken, requireRole("student"), registrationController.registerForEvent);
router.get("/my", verifyToken, requireRole("student"), registrationController.getMyRegistrations);
router.delete("/:registrationId/cancel", verifyToken, requireRole("student"), registrationController.cancelRegistration);

// QR event pass for a confirmed registration (owning student or admin)
router.get("/:registrationId/qr", verifyToken, requireRole(["student", "admin"]), attendanceController.getRegistrationPass);

// Admin endpoints
router.get("/all", verifyToken, requireRole("admin"), registrationController.getAllRegistrations);
router.get("/event/:eventId", verifyToken, requireRole("admin"), registrationController.getEventParticipants);
router.put("/:registrationId/status", verifyToken, requireRole("admin"), registrationController.updateRegistrationStatus);

module.exports = router;
