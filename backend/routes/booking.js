const express = require("express");
const router = express.Router();

const db = require("../db");
const { authenticateToken } = require("../middleware/auth");

// ======================================
// CREATE BOOKING
// POST /api/bookings
// ======================================
router.post("/", authenticateToken, async (req, res) => {
    try {
        const {
            package_id,
            hotel_id,
            travel_date,
            number_of_people
        } = req.body;

        if (!package_id || !travel_date || !number_of_people) {
            return res.status(400).json({
                success: false,
                message: "Package, travel date, and number of people are required."
            });
        }

        if (Number(number_of_people) < 1) {
            return res.status(400).json({
                success: false,
                message: "Number of people must be at least 1."
            });
        }

        // Get package price
        const [packages] = await db.query(
            "SELECT id, name, price FROM packages WHERE id = ?",
            [package_id]
        );

        if (packages.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Selected package not found."
            });
        }

        const packagePrice = Number(packages[0].price);
        let hotelPrice = 0;

        if (hotel_id) {
            const [hotels] = await db.query(
                "SELECT id, name, price_per_night FROM hotels WHERE id = ?",
                [hotel_id]
            );
            if (hotels.length > 0) {
                hotelPrice = Number(hotels[0].price_per_night || 0);
            }
        }

        const totalAmount = (packagePrice + hotelPrice) * Number(number_of_people);

        const bookingDate = new Date().toISOString().split("T")[0];

        const [result] = await db.query(
            `INSERT INTO bookings
            (user_id, package_id, hotel_id, booking_date, travel_date, number_of_people, total_amount, status)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
            [
                req.user.id,
                package_id,
                hotel_id || null,
                bookingDate,
                travel_date,
                Number(number_of_people),
                totalAmount
            ]
        );

        res.status(201).json({
            success: true,
            message: "Booking created successfully!",
            booking: {
                id: result.insertId,
                package_id: package_id,
                hotel_id: hotel_id || null,
                travel_date: travel_date,
                number_of_people: Number(number_of_people),
                total_amount: totalAmount,
                status: "pending"
            }
        });

    } catch (error) {
        console.error("Create booking error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to create booking."
        });
    }
});


// ======================================
// GET MY BOOKINGS
// GET /api/bookings/my-bookings
// ======================================
router.get("/my-bookings", authenticateToken, async (req, res) => {
    try {
        const [bookings] = await db.query(
            `SELECT
                b.id,
                b.package_id,
                b.hotel_id,
                b.booking_date,
                b.travel_date,
                b.number_of_people,
                b.total_amount,
                b.status,
                p.name AS package_name,
                p.destination AS package_destination,
                p.duration AS package_duration,
                h.name AS hotel_name,
                h.location AS hotel_location
             FROM bookings b
             LEFT JOIN packages p ON b.package_id = p.id
             LEFT JOIN hotels h ON b.hotel_id = h.id
             WHERE b.user_id = ?
             ORDER BY b.id DESC`,
            [req.user.id]
        );

        res.json({
            success: true,
            bookings: bookings
        });

    } catch (error) {
        console.error("Fetch bookings error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to load bookings."
        });
    }
});

module.exports = router;