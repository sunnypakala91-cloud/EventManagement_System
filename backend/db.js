const mysql = require("mysql2/promise");
const fs = require("fs");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const dbConfig = {
    host: process.env.DB_HOST || "localhost",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "root",
    port: parseInt(process.env.DB_PORT || "3306", 10),
    waitForConnections: true,
    connectionLimit: 15,
    queueLimit: 0,
    multipleStatements: true
};

const pool = mysql.createPool({
    ...dbConfig,
    database: process.env.DB_NAME || "pbr_vits_event_management"
});

/**
 * Ensures the database and required tables exist.
 */
async function initDB() {
    try {
        // First connect without database selected to ensure DB exists
        const rootConn = await mysql.createConnection({
            host: dbConfig.host,
            user: dbConfig.user,
            password: dbConfig.password,
            port: dbConfig.port,
            multipleStatements: true
        });

        const dbName = process.env.DB_NAME || "pbr_vits_event_management";
        await rootConn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
        await rootConn.end();

        // Read and execute schema
        const schemaPath = path.join(__dirname, "schema.sql");
        if (fs.existsSync(schemaPath)) {
            const schemaSql = fs.readFileSync(schemaPath, "utf8");
            await pool.query(schemaSql);
        }

        console.log(`[Database] Connected to MySQL database "${dbName}" successfully.`);
    } catch (error) {
        console.error("[Database] Initialization error:", error.message);
    }
}

module.exports = {
    pool,
    initDB
};