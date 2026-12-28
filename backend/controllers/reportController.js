const { pool } = require("../db");

/**
 * Admin: Get overview KPI statistics for admin dashboard
 */
const getDashboardStats = async (req, res) => {
    try {
        // Run count queries in parallel
        const [
            [studentsCount],
            [eventsCount],
            [upcomingCount],
            [registrationsCount],
            [announcementsCount],
            [feedbackCount],
            [avgRating],
            recentRegistrations,
            recentEvents
        ] = await Promise.all([
            pool.query("SELECT COUNT(*) AS total FROM users WHERE role = 'student'"),
            pool.query("SELECT COUNT(*) AS total FROM events"),
            pool.query("SELECT COUNT(*) AS total FROM events WHERE event_date >= CURDATE() AND status != 'Cancelled'"),
            pool.query("SELECT COUNT(*) AS total FROM registrations WHERE status != 'Cancelled'"),
            pool.query("SELECT COUNT(*) AS total FROM announcements"),
            pool.query("SELECT COUNT(*) AS total FROM feedback"),
            pool.query("SELECT ROUND(COALESCE(AVG(rating), 0), 1) AS avg_rating FROM feedback"),
            pool.query(`
                SELECT r.registration_id, r.registration_date, r.status,
                       u.name AS student_name, u.email AS student_email, u.department,
                       e.event_name, e.category
                FROM registrations r
                JOIN users u ON r.user_id = u.id
                JOIN events e ON r.event_id = e.event_id
                ORDER BY r.registration_date DESC
                LIMIT 5
            `),
            pool.query(`
                SELECT event_id, event_name, category, DATE_FORMAT(event_date, '%Y-%m-%d') AS event_date, status,
                       (SELECT COUNT(*) FROM registrations r WHERE r.event_id = e.event_id AND r.status != 'Cancelled') AS reg_count,
                       max_participants
                FROM events e
                ORDER BY created_at DESC
                LIMIT 5
            `)
        ]);

        return res.status(200).json({
            success: true,
            stats: {
                totalStudents: studentsCount[0].total,
                totalEvents: eventsCount[0].total,
                upcomingEvents: upcomingCount[0].total,
                totalRegistrations: registrationsCount[0].total,
                totalAnnouncements: announcementsCount[0].total,
                totalFeedback: feedbackCount[0].total,
                averageRating: avgRating[0].avg_rating
            },
            recentRegistrations: recentRegistrations[0],
            recentEvents: recentEvents[0]
        });
    } catch (error) {
        console.error("GetDashboardStats Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to load dashboard statistics."
        });
    }
};

/**
 * Admin: Get detailed analytics for Reports page
 */
const getAnalytics = async (req, res) => {
    try {
        // 1. Category-wise event counts and registrations
        const [categoryBreakdown] = await pool.query(`
            SELECT 
                e.category,
                COUNT(DISTINCT e.event_id) AS total_events,
                COUNT(r.registration_id) AS total_registrations
            FROM events e
            LEFT JOIN registrations r ON e.event_id = r.event_id AND r.status != 'Cancelled'
            GROUP BY e.category
            ORDER BY total_registrations DESC
        `);

        // 2. Event-wise registrations with capacity & fill rate
        const [eventPerformance] = await pool.query(`
            SELECT 
                e.event_id,
                e.event_name,
                e.category,
                DATE_FORMAT(e.event_date, '%Y-%m-%d') AS event_date,
                e.max_participants,
                e.status,
                COUNT(r.registration_id) AS registered_count,
                ROUND((COUNT(r.registration_id) / e.max_participants) * 100, 1) AS fill_rate_percent,
                ROUND(COALESCE(AVG(f.rating), 0), 1) AS avg_rating,
                COUNT(DISTINCT f.feedback_id) AS feedback_count
            FROM events e
            LEFT JOIN registrations r ON e.event_id = r.event_id AND r.status != 'Cancelled'
            LEFT JOIN feedback f ON e.event_id = f.event_id
            GROUP BY e.event_id
            ORDER BY registered_count DESC
        `);

        // 3. Department-wise participation
        const [deptParticipation] = await pool.query(`
            SELECT 
                u.department,
                COUNT(DISTINCT u.id) AS total_students,
                COUNT(r.registration_id) AS total_registrations
            FROM users u
            LEFT JOIN registrations r ON u.id = r.user_id AND r.status != 'Cancelled'
            WHERE u.role = 'student'
            GROUP BY u.department
            ORDER BY total_registrations DESC
        `);

        // 4. Registration status distribution
        const [statusBreakdown] = await pool.query(`
            SELECT 
                status,
                COUNT(*) AS count
            FROM registrations
            GROUP BY status
        `);

        return res.status(200).json({
            success: true,
            categoryBreakdown,
            eventPerformance,
            deptParticipation,
            statusBreakdown
        });
    } catch (error) {
        console.error("GetAnalytics Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to generate analytics report."
        });
    }
};

module.exports = {
    getDashboardStats,
    getAnalytics
};
