const express = require("express");
const router = express.Router();
const certificateController = require("../controllers/certificateController");
const { verifyToken, requireRole } = require("../middleware/auth");

// ------------------------------------------------------------------
// Administrator endpoints (admin role enforced on the server)
// ------------------------------------------------------------------
router.get("/admin/events", verifyToken, requireRole("admin"), certificateController.getAdminEvents);
router.get("/admin/events/:eventId/students", verifyToken, requireRole("admin"), certificateController.getEventStudents);
router.get("/admin/stats", verifyToken, requireRole("admin"), certificateController.getCertificateStats);
router.get("/admin/preview", verifyToken, requireRole("admin"), certificateController.previewCertificate);
router.get("/admin", verifyToken, requireRole("admin"), certificateController.listAdminCertificates);
router.post("/admin/issue", verifyToken, requireRole("admin"), certificateController.issueCertificate);
router.post("/admin/issue-bulk", verifyToken, requireRole("admin"), certificateController.issueBulkCertificates);
router.patch("/admin/:certificateId/revoke", verifyToken, requireRole("admin"), certificateController.revokeCertificate);

// ------------------------------------------------------------------
// Student endpoints (studentId is always derived from the JWT)
// ------------------------------------------------------------------
router.get("/my-certificates", verifyToken, requireRole("student"), certificateController.getMyCertificates);

// Admin OR owning student may download.
router.get("/:certificateId/download", verifyToken, requireRole(["admin", "student"]), certificateController.downloadCertificate);

module.exports = router;
