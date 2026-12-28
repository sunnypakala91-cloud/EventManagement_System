const express = require("express");
const router = express.Router();
const feedbackController = require("../controllers/feedbackController");
const { verifyToken, requireRole } = require("../middleware/auth");

// Student endpoints
router.post("/", verifyToken, requireRole("student"), feedbackController.submitFeedback);
router.get("/my", verifyToken, requireRole("student"), feedbackController.getMyFeedback);

// Admin endpoints
router.get("/all", verifyToken, requireRole("admin"), feedbackController.getAllFeedback);

module.exports = router;
