const express = require("express");
const router = express.Router();
const db = require("../db");
const { authenticateToken, requireAdmin } = require("../middleware/auth");

// All admin routes require admin authentication
router.use(authenticateToken, requireAdmin);

// ==========================================
// ADMIN DASHBOARD STATS
// GET /api/admin/stats
// ==========================================
router.get("/stats", async (req, res) => {
    try {
        const [[usersCount]] = await db.query("SELECT COUNT(*) AS total_users FROM users");
        const [[destCount]] = await db.query("SELECT COUNT(*) AS total_destinations FROM destinations");
        const [[packCount]] = await db.query("SELECT COUNT(*) AS total_packages FROM packages");
        const [[hotelCount]] = await db.query("SELECT COUNT(*) AS total_hotels FROM hotels");
        const [[bookCount]] = await db.query("SELECT COUNT(*) AS total_bookings FROM bookings");
        const [[pendingCount]] = await db.query("SELECT COUNT(*) AS pending_bookings FROM bookings WHERE status = 'pending'");
        const [[confirmedCount]] = await db.query("SELECT COUNT(*) AS confirmed_bookings FROM bookings WHERE status = 'confirmed'");
        const [[revenueResult]] = await db.query("SELECT COALESCE(SUM(total_amount), 0) AS total_revenue FROM bookings WHERE status != 'cancelled'");

        res.json({
            success: true,
            stats: {
                total_users: usersCount.total_users,
                total_destinations: destCount.total_destinations,
                total_packages: packCount.total_packages,
                total_hotels: hotelCount.total_hotels,
                total_bookings: bookCount.total_bookings,
                pending_bookings: pendingCount.pending_bookings,
                confirmed_bookings: confirmedCount.confirmed_bookings,
                total_revenue: Number(revenueResult.total_revenue)
            }
        });
    } catch (error) {
        console.error("Admin stats error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to load admin statistics",
            error: error.message
        });
    }
});

// ==========================================
// GET ALL BOOKINGS
// GET /api/admin/bookings
// ==========================================
router.get("/bookings", async (req, res) => {
    try {
        const [bookings] = await db.query(`
            SELECT
                b.id,
                b.user_id,
                b.package_id,
                b.hotel_id,
                b.booking_date,
                b.travel_date,
                b.number_of_people,
                b.total_amount,
                b.status,
                u.name AS user_name,
                u.email AS user_email,
                p.name AS package_name,
                h.name AS hotel_name
            FROM bookings b
            LEFT JOIN users u ON b.user_id = u.id
            LEFT JOIN packages p ON b.package_id = p.id
            LEFT JOIN hotels h ON b.hotel_id = h.id
            ORDER BY b.id DESC
        `);

        res.json({
            success: true,
            bookings
        });
    } catch (error) {
        console.error("Admin bookings error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to load bookings",
            error: error.message
        });
    }
});

// ==========================================
// UPDATE BOOKING STATUS
// PUT /api/admin/bookings/:id/status
// ==========================================
router.put("/bookings/:id/status", async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        const validStatuses = ["pending", "confirmed", "cancelled"];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid status. Must be 'pending', 'confirmed', or 'cancelled'"
            });
        }

        const [result] = await db.query(
            "UPDATE bookings SET status = ? WHERE id = ?",
            [status, id]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                success: false,
                message: "Booking not found"
            });
        }

        res.json({
            success: true,
            message: `Booking #${id} status updated to ${status}`
        });
    } catch (error) {
        console.error("Update booking status error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to update booking status",
            error: error.message
        });
    }
});

// ==========================================
// GET ALL USERS
// GET /api/admin/users
// ==========================================
router.get("/users", async (req, res) => {
    try {
        const [users] = await db.query(
            "SELECT id, name, email, role, created_at FROM users ORDER BY id DESC"
        );

        res.json({
            success: true,
            users
        });
    } catch (error) {
        console.error("Admin users error:", error.message);
        res.status(500).json({
            success: false,
            message: "Failed to load users",
            error: error.message
        });
    }
});

module.exports = router;
