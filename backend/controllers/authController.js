const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { pool } = require("../db");
const { JWT_SECRET } = require("../middleware/auth");

/**
 * Register a new student
 */
const register = async (req, res) => {
    try {
        const { name, email, password, phone, department, year } = req.body;

        // Validation
        if (!name || !email || !password || !phone || !department || !year) {
            return res.status(400).json({
                success: false,
                message: "All fields are required: name, email, password, phone, department, year."
            });
        }

        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(email)) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid email address."
            });
        }

        if (password.length < 6) {
            return res.status(400).json({
                success: false,
                message: "Password must be at least 6 characters long."
            });
        }

        const phoneRegex = /^[0-9+ -]{10,15}$/;
        if (!phoneRegex.test(phone)) {
            return res.status(400).json({
                success: false,
                message: "Please enter a valid phone number (at least 10 digits)."
            });
        }

        // Check if email already registered
        const [existing] = await pool.query("SELECT id FROM users WHERE email = ?", [email.trim().toLowerCase()]);
        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                message: "This email address is already registered. Please login instead."
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Insert new user
        const [result] = await pool.query(
            `INSERT INTO users (name, email, password, phone, department, year, role)
             VALUES (?, ?, ?, ?, ?, ?, 'student')`,
            [name.trim(), email.trim().toLowerCase(), hashedPassword, phone.trim(), department.trim(), year.trim()]
        );

        const newUserId = result.insertId;

        // Generate JWT token
        const token = jwt.sign(
            { id: newUserId, role: "student" },
            JWT_SECRET,
            { expiresIn: "7d" }
        );

        return res.status(201).json({
            success: true,
            message: "Student registration successful! Welcome to PBR VITS.",
            token,
            user: {
                id: newUserId,
                name: name.trim(),
                email: email.trim().toLowerCase(),
                phone: phone.trim(),
                department: department.trim(),
                year: year.trim(),
                role: "student"
            }
        });
    } catch (error) {
        console.error("Register Error:", error);
        return res.status(500).json({
            success: false,
            message: "Server error during registration. Please try again later."
        });
    }
};

/**
 * User login (Student or Admin)
 */
const login = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required."
            });
        }

        // Find user by email
        const [users] = await pool.query(
            "SELECT * FROM users WHERE email = ?",
            [email.trim().toLowerCase()]
        );

        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        const user = users[0];

        // Compare password
        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        // Generate JWT token
        const token = jwt.sign(
            { id: user.id, role: user.role },
            JWT_SECRET,
            { expiresIn: "7d" }
        );

        return res.status(200).json({
            success: true,
            message: `Welcome back, ${user.name}!`,
            token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                department: user.department,
                year: user.year,
                role: user.role
            }
        });
    } catch (error) {
        console.error("Login Error:", error);
        return res.status(500).json({
            success: false,
            message: "Server error during login. Please try again later."
        });
    }
};

/**
 * Get current user profile
 */
const getProfile = async (req, res) => {
    try {
        const [users] = await pool.query(
            `SELECT u.id, u.name, u.email, u.phone, u.department, u.year, u.role, u.created_at,
                    (SELECT COUNT(*) FROM registrations r WHERE r.user_id = u.id AND r.status != 'Cancelled') AS total_registrations
             FROM users u WHERE u.id = ?`,
            [req.user.id]
        );

        if (users.length === 0) {
            return res.status(404).json({
                success: false,
                message: "User profile not found."
            });
        }

        return res.status(200).json({
            success: true,
            user: users[0]
        });
    } catch (error) {
        console.error("GetProfile Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve user profile."
        });
    }
};

/**
 * Update current user profile and password
 */
const updateProfile = async (req, res) => {
    try {
        const { name, phone, department, year, currentPassword, newPassword } = req.body;

        const updates = [];
        const params = [];

        if (name) {
            updates.push("name = ?");
            params.push(name.trim());
        }
        if (phone) {
            updates.push("phone = ?");
            params.push(phone.trim());
        }
        if (department) {
            updates.push("department = ?");
            params.push(department.trim());
        }
        if (year) {
            updates.push("year = ?");
            params.push(year.trim());
        }

        // If updating password
        if (newPassword) {
            if (!currentPassword) {
                return res.status(400).json({
                    success: false,
                    message: "Current password is required to change password."
                });
            }
            if (newPassword.length < 6) {
                return res.status(400).json({
                    success: false,
                    message: "New password must be at least 6 characters."
                });
            }

            const [userRecord] = await pool.query("SELECT password FROM users WHERE id = ?", [req.user.id]);
            const isMatch = await bcrypt.compare(currentPassword, userRecord[0].password);
            if (!isMatch) {
                return res.status(400).json({
                    success: false,
                    message: "Incorrect current password."
                });
            }

            const hashedNewPassword = await bcrypt.hash(newPassword, 10);
            updates.push("password = ?");
            params.push(hashedNewPassword);
        }

        if (updates.length === 0) {
            return res.status(400).json({
                success: false,
                message: "No fields provided for update."
            });
        }

        params.push(req.user.id);
        await pool.query(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, params);

        return res.status(200).json({
            success: true,
            message: "Profile updated successfully."
        });
    } catch (error) {
        console.error("UpdateProfile Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to update profile."
        });
    }
};

/**
 * Admin: Get all registered students
 */
const getAllStudents = async (req, res) => {
    try {
        const { search, department, year } = req.query;

        let query = `
            SELECT u.id, u.name, u.email, u.phone, u.department, u.year, u.created_at,
                   COUNT(r.registration_id) AS registration_count
            FROM users u
            LEFT JOIN registrations r ON u.id = r.user_id AND r.status != 'Cancelled'
            WHERE u.role = 'student'
        `;
        const params = [];

        if (search) {
            query += ` AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ?)`;
            const s = `%${search}%`;
            params.push(s, s, s);
        }

        if (department) {
            query += ` AND u.department = ?`;
            params.push(department);
        }

        if (year) {
            query += ` AND u.year = ?`;
            params.push(year);
        }

        query += ` GROUP BY u.id ORDER BY u.created_at DESC`;

        const [students] = await pool.query(query, params);

        return res.status(200).json({
            success: true,
            students
        });
    } catch (error) {
        console.error("GetAllStudents Error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to fetch student directory."
        });
    }
};

module.exports = {
    register,
    login,
    getProfile,
    updateProfile,
    getAllStudents
};
