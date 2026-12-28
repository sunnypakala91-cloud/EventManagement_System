const express = require("express");
const router = express.Router();
const announcementController = require("../controllers/announcementController");
const { verifyToken, requireRole } = require("../middleware/auth");

// Public endpoints
router.get("/", announcementController.getAnnouncements);

// Admin endpoints
router.post("/", verifyToken, requireRole("admin"), announcementController.createAnnouncement);
router.put("/:id", verifyToken, requireRole("admin"), announcementController.updateAnnouncement);
router.delete("/:id", verifyToken, requireRole("admin"), announcementController.deleteAnnouncement);

module.exports = router;
