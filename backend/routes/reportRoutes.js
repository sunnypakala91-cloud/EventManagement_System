const express = require("express");
const router = express.Router();
const reportController = require("../controllers/reportController");
const { verifyToken, requireRole } = require("../middleware/auth");

// Admin endpoints
router.get("/dashboard-stats", verifyToken, requireRole("admin"), reportController.getDashboardStats);
router.get("/analytics", verifyToken, requireRole("admin"), reportController.getAnalytics);

module.exports = router;
