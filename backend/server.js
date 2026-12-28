const express = require("express");
const cors = require("cors");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env"), override: true });

const { initDB } = require("./db");

// Import route modules
const authRoutes = require("./routes/authRoutes");
const eventRoutes = require("./routes/eventRoutes");
const registrationRoutes = require("./routes/registrationRoutes");
const announcementRoutes = require("./routes/announcementRoutes");
const feedbackRoutes = require("./routes/feedbackRoutes");
const reportRoutes = require("./routes/reportRoutes");
// DIGITAL CERTIFICATES MODULE
const certificateRoutes = require("./routes/certificateRoutes");
// QR EVENT ENTRY & ATTENDANCE MODULE
const attendanceRoutes = require("./routes/attendanceRoutes");
// AI CHATBOT INTEGRATION
const chatbotRoutes = require("./routes/chatbotRoutes");

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve frontend static files
const frontendPath = path.join(__dirname, "..", "frontend");
app.use(express.static(frontendPath));

// API Health Check
app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        project: "PBR VITS College Event Management System",
        college: "PBR VITS",
        status: "operational",
        timestamp: new Date().toISOString()
    });
});

// Mount API routes
app.use("/api/auth", authRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/registrations", registrationRoutes);
app.use("/api/announcements", announcementRoutes);
app.use("/api/feedback", feedbackRoutes);
app.use("/api/reports", reportRoutes);
// DIGITAL CERTIFICATES MODULE
app.use("/api/certificates", certificateRoutes);
// QR EVENT ENTRY & ATTENDANCE MODULE
app.use("/api/attendance", attendanceRoutes);
// AI CHATBOT INTEGRATION
app.use("/api/chatbot", chatbotRoutes);

// 404 Handler for API routes
app.use("/api", (req, res) => {
    res.status(404).json({
        success: false,
        message: `API endpoint "${req.method} ${req.originalUrl}" not found.`
    });
});

// Fallback to 404.html for any unhandled web pages
app.use((req, res) => {
    const notFoundPage = path.join(frontendPath, "404.html");
    res.status(404).sendFile(notFoundPage);
});

// Centralized Error Handling Middleware
app.use((err, req, res, next) => {
    console.error("[Server Error]", err.stack || err);
    res.status(err.status || 500).json({
        success: false,
        message: err.message || "An unexpected internal server error occurred."
    });
});

// Initialize database and start server
async function startServer() {
    try {
        await initDB();
        app.listen(PORT, () => {
            console.log("=================================================");
            console.log("🎓 PBR VITS COLLEGE EVENT MANAGEMENT SYSTEM");
            console.log(
                "OpenRouter API key loaded:",
                process.env.OPENROUTER_API_KEY ? "YES" : "NO"
            );
            console.log(`🌐 Server running at: http://localhost:${PORT}`);
            console.log(`📱 Frontend accessible at: http://localhost:${PORT}/index.html`);
            console.log(`📡 REST API Health: http://localhost:${PORT}/api/health`);
            console.log("=================================================");
        });
    } catch (error) {
        console.error("Failed to start server:", error);
        process.exit(1);
    }
}

startServer();