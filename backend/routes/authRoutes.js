const express = require("express");
const router = express.Router();
const authController = require("../controllers/authController");
const { verifyToken, requireRole } = require("../middleware/auth");

// Public endpoints
router.post("/register", authController.register);
router.post("/login", authController.login);

// Protected endpoints
router.get("/profile", verifyToken, authController.getProfile);
router.put("/profile", verifyToken, authController.updateProfile);

// Admin-only endpoints
router.get("/students", verifyToken, requireRole("admin"), authController.getAllStudents);

module.exports = router;
