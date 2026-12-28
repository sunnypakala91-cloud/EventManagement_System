const jwt = require("jsonwebtoken");
const { pool } = require("../db");

const JWT_SECRET = process.env.JWT_SECRET || "pbr_vits_college_events_secret_key_2026_super_secure";

/**
 * Verifies JWT token from Authorization header (Bearer <token>)
 */
const verifyToken = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Access denied. Authentication token is missing."
            });
        }

        const token = authHeader.split(" ")[1];
        const decoded = jwt.verify(token, JWT_SECRET);

        // Fetch fresh user data from database to ensure user still exists
        const [users] = await pool.query(
            "SELECT id, name, email, phone, department, year, role FROM users WHERE id = ?",
            [decoded.id]
        );

        if (!users || users.length === 0) {
            return res.status(401).json({
                success: false,
                message: "User session is invalid. Please log in again."
            });
        }

        req.user = users[0];
        next();
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Invalid or expired session token. Please log in again."
        });
    }
};

/**
 * Optional token parser - doesn't block unauthenticated requests,
 * but attaches req.user if a valid token is provided.
 */
const optionalToken = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith("Bearer ")) {
            const token = authHeader.split(" ")[1];
            const decoded = jwt.verify(token, JWT_SECRET);
            const [users] = await pool.query(
                "SELECT id, name, email, phone, department, year, role FROM users WHERE id = ?",
                [decoded.id]
            );
            if (users && users.length > 0) {
                req.user = users[0];
            }
        }
    } catch (err) {
        // Ignore token errors for optional auth
    }
    next();
};

/**
 * Enforces role-based authorization
 * @param {Array<string>|string} allowedRoles - e.g. ['admin'] or ['student', 'admin']
 */
const requireRole = (allowedRoles) => {
    const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: "Authentication required."
            });
        }

        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: `Access denied. Requires one of: ${roles.join(", ")}.`
            });
        }

        next();
    };
};

module.exports = {
    verifyToken,
    optionalToken,
    requireRole,
    JWT_SECRET
};