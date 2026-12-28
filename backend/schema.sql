-- =================================================================
-- PBR VITS College Event Management System
-- Database: pbr_vits_event_management
-- =================================================================

CREATE DATABASE IF NOT EXISTS pbr_vits_event_management
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE pbr_vits_event_management;

-- 1. USERS TABLE
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    department VARCHAR(100) NOT NULL,
    year VARCHAR(20) NOT NULL,
    role ENUM('student', 'admin') DEFAULT 'student',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_user_email (email),
    INDEX idx_user_role (role)
) ENGINE=InnoDB;

-- 2. EVENTS TABLE
CREATE TABLE IF NOT EXISTS events (
    event_id INT AUTO_INCREMENT PRIMARY KEY,
    event_name VARCHAR(200) NOT NULL,
    category ENUM('Technical', 'Cultural', 'Sports', 'Workshop', 'Seminar', 'Other') NOT NULL,
    description TEXT NOT NULL,
    event_date DATE NOT NULL,
    event_time TIME NOT NULL,
    venue VARCHAR(200) NOT NULL,
    organizer VARCHAR(150) NOT NULL,
    registration_deadline DATE NOT NULL,
    max_participants INT NOT NULL,
    image VARCHAR(255) DEFAULT NULL,
    status ENUM('Upcoming', 'Ongoing', 'Completed', 'Cancelled') DEFAULT 'Upcoming',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_event_date (event_date),
    INDEX idx_event_category (category),
    INDEX idx_event_status (status)
) ENGINE=InnoDB;

-- 3. REGISTRATIONS TABLE
CREATE TABLE IF NOT EXISTS registrations (
    registration_id INT AUTO_INCREMENT PRIMARY KEY,
    event_id INT NOT NULL,
    user_id INT NOT NULL,
    registration_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    status ENUM('Confirmed', 'Cancelled', 'Attended') DEFAULT 'Confirmed',
    FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY unique_user_event (event_id, user_id),
    INDEX idx_reg_event (event_id),
    INDEX idx_reg_user (user_id),
    INDEX idx_reg_status (status)
) ENGINE=InnoDB;

-- 4. ANNOUNCEMENTS TABLE
CREATE TABLE IF NOT EXISTS announcements (
    announcement_id INT AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_announcement_date (created_at)
) ENGINE=InnoDB;

-- 5. FEEDBACK TABLE
CREATE TABLE IF NOT EXISTS feedback (
    feedback_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    event_id INT NOT NULL,
    rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
    comments TEXT NOT NULL,
    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE,
    INDEX idx_feedback_event (event_id),
    INDEX idx_feedback_user (user_id)
) ENGINE=InnoDB;

-- 6. DIGITAL CERTIFICATES TABLE
-- Stores participation certificate records. PDF files are rendered on demand
-- from these validated records, not stored in the database.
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

-- 7. REGISTRATION QR PASSES TABLE
-- One signed QR entry pass per registration. Only the SHA-256 hash of the
-- signed pass token is stored; the raw token is derived with HMAC on demand.
CREATE TABLE IF NOT EXISTS registration_qr_passes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    registration_id INT NOT NULL,
    event_id INT NOT NULL,
    user_id INT NOT NULL,
    pass_token_hash CHAR(64) NOT NULL,
    token_created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    revoked_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_qrpass_registration FOREIGN KEY (registration_id) REFERENCES registrations(registration_id) ON DELETE CASCADE,
    CONSTRAINT fk_qrpass_event FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE,
    CONSTRAINT fk_qrpass_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY unique_qrpass_registration (registration_id),
    INDEX idx_qrpass_token_hash (pass_token_hash),
    INDEX idx_qrpass_event (event_id)
) ENGINE=InnoDB;

-- 8. ATTENDANCE TABLE
-- Exactly one check-in record per registration (enforced by a UNIQUE key),
-- so a QR code can never be scanned twice.
CREATE TABLE IF NOT EXISTS attendance (
    attendance_id INT AUTO_INCREMENT PRIMARY KEY,
    registration_id INT NOT NULL,
    event_id INT NOT NULL,
    student_id INT NOT NULL,
    checked_in_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    checked_in_by INT NULL,
    CONSTRAINT fk_att_registration FOREIGN KEY (registration_id) REFERENCES registrations(registration_id) ON DELETE CASCADE,
    CONSTRAINT fk_att_event FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE,
    CONSTRAINT fk_att_student FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_att_checked_in_by FOREIGN KEY (checked_in_by) REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE KEY unique_attendance_registration (registration_id),
    INDEX idx_att_event (event_id),
    INDEX idx_att_student (student_id)
) ENGINE=InnoDB;
