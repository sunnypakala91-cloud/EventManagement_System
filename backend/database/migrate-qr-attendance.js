/**
 * Safe migration for the QR-Code Event Entry & Attendance module.
 *
 * Creates two helper tables if they do not already exist:
 *   - registration_qr_passes : unique signed pass token per registration
 *   - attendance             : one check-in record per registration
 *
 * It does NOT drop, truncate, or alter any existing table or record.
 *
 * Usage: node backend/database/migrate-qr-attendance.js
 */
const { pool, initDB } = require("../db");

async function migrate() {
    try {
        console.log("[QR Attendance] Ensuring database is initialized...");
        await initDB();

        console.log("[QR Attendance] Creating registration_qr_passes table if missing...");
        await pool.query(`
            CREATE TABLE IF NOT EXISTS registration_qr_passes (
                id INT AUTO_INCREMENT PRIMARY KEY,
                registration_id INT NOT NULL,
                event_id INT NOT NULL,
                user_id INT NOT NULL,
                pass_token_hash CHAR(64) NOT NULL,
                token_created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                revoked_at TIMESTAMP NULL DEFAULT NULL,
                CONSTRAINT fk_qrpass_registration FOREIGN KEY (registration_id)
                    REFERENCES registrations(registration_id) ON DELETE CASCADE,
                CONSTRAINT fk_qrpass_event FOREIGN KEY (event_id)
                    REFERENCES events(event_id) ON DELETE CASCADE,
                CONSTRAINT fk_qrpass_user FOREIGN KEY (user_id)
                    REFERENCES users(id) ON DELETE CASCADE,
                UNIQUE KEY unique_qrpass_registration (registration_id),
                INDEX idx_qrpass_token_hash (pass_token_hash),
                INDEX idx_qrpass_event (event_id)
            ) ENGINE=InnoDB;
        `);

        console.log("[QR Attendance] Creating attendance table if missing...");
        await pool.query(`
            CREATE TABLE IF NOT EXISTS attendance (
                attendance_id INT AUTO_INCREMENT PRIMARY KEY,
                registration_id INT NOT NULL,
                event_id INT NOT NULL,
                student_id INT NOT NULL,
                checked_in_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                checked_in_by INT NULL,
                CONSTRAINT fk_att_registration FOREIGN KEY (registration_id)
                    REFERENCES registrations(registration_id) ON DELETE CASCADE,
                CONSTRAINT fk_att_event FOREIGN KEY (event_id)
                    REFERENCES events(event_id) ON DELETE CASCADE,
                CONSTRAINT fk_att_student FOREIGN KEY (student_id)
                    REFERENCES users(id) ON DELETE CASCADE,
                CONSTRAINT fk_att_checked_in_by FOREIGN KEY (checked_in_by)
                    REFERENCES users(id) ON DELETE SET NULL,
                UNIQUE KEY unique_attendance_registration (registration_id),
                INDEX idx_att_event (event_id),
                INDEX idx_att_student (student_id)
            ) ENGINE=InnoDB;
        `);

        console.log("[QR Attendance] Migration completed successfully.");
        process.exit(0);
    } catch (error) {
        console.error("[QR Attendance] Migration error:", error.message);
        process.exit(1);
    }
}

migrate();