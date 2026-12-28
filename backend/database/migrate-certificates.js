/**
 * Safe migration for the Digital Certificates module.
 * Creates the `certificates` table if it does not already exist.
 * Does NOT drop, truncate, or modify any existing table or data.
 *
 * Usage: node backend/database/migrate-certificates.js
 */
const { pool, initDB } = require("../db");

async function migrate() {
    try {
        console.log("[Certificates] Ensuring database is initialized...");
        await initDB();

        console.log("[Certificates] Creating certificates table if missing...");
        await pool.query(`
            CREATE TABLE IF NOT EXISTS certificates (
                id INT AUTO_INCREMENT PRIMARY KEY,
                certificate_number VARCHAR(60) NOT NULL UNIQUE,
                student_id INT NOT NULL,
                event_id INT NOT NULL,
                issued_by INT NULL,
                issued_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                status ENUM('issued', 'revoked') DEFAULT 'issued',
                revoked_at TIMESTAMP NULL DEFAULT NULL,
                revoked_by INT NULL,
                revocation_reason TEXT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                CONSTRAINT fk_cert_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
                CONSTRAINT fk_cert_event FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE,
                CONSTRAINT fk_cert_issued_by FOREIGN KEY (issued_by) REFERENCES users(id) ON DELETE SET NULL,
                CONSTRAINT fk_cert_revoked_by FOREIGN KEY (revoked_by) REFERENCES users(id) ON DELETE SET NULL,
                UNIQUE KEY unique_student_event_certificate (student_id, event_id),
                INDEX idx_cert_student (student_id),
                INDEX idx_cert_event (event_id),
                INDEX idx_cert_status (status)
            ) ENGINE=InnoDB;
        `);

        console.log("[Certificates] Migration completed successfully.");
        process.exit(0);
    } catch (error) {
        console.error("[Certificates] Migration error:", error.message);
        process.exit(1);
    }
}

migrate();
