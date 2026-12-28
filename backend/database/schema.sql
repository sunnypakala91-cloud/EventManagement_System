-- Create Database
CREATE DATABASE IF NOT EXISTS tourism_management;

USE tourism_management;


-- =========================================
-- 1. USERS TABLE
-- =========================================

CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role ENUM('admin', 'user') DEFAULT 'user',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);


-- =========================================
-- 2. DESTINATIONS TABLE
-- =========================================

CREATE TABLE IF NOT EXISTS destinations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    state VARCHAR(100),
    country VARCHAR(100) DEFAULT 'India',
    description TEXT,
    image_url VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);


-- =========================================
-- 3. PLACES TABLE
-- =========================================

CREATE TABLE IF NOT EXISTS places (
    id INT AUTO_INCREMENT PRIMARY KEY,
    destination_id INT NOT NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    entry_fee DECIMAL(10,2) DEFAULT 0,
    opening_time TIME,
    closing_time TIME,
    image_url VARCHAR(255),

    FOREIGN KEY (destination_id)
    REFERENCES destinations(id)
    ON DELETE CASCADE
);


-- =========================================
-- 4. HOTELS TABLE
-- =========================================

CREATE TABLE IF NOT EXISTS hotels (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    location VARCHAR(150) NOT NULL,
    price_per_night DECIMAL(10,2) NOT NULL,
    rating DECIMAL(2,1) DEFAULT 0,
    description TEXT,
    image_url VARCHAR(255),
    available_rooms INT DEFAULT 0
);


-- =========================================
-- 5. TOUR PACKAGES TABLE
-- =========================================

CREATE TABLE IF NOT EXISTS packages (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    destination VARCHAR(150) NOT NULL,
    duration VARCHAR(50),
    price DECIMAL(10,2) NOT NULL,
    description TEXT,
    image_url VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);


-- =========================================
-- 6. BOOKINGS TABLE
-- =========================================

CREATE TABLE IF NOT EXISTS bookings (
    id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    package_id INT,
    hotel_id INT,
    booking_date DATE NOT NULL,
    travel_date DATE NOT NULL,
    number_of_people INT DEFAULT 1,
    total_amount DECIMAL(10,2) NOT NULL,
    status ENUM('pending', 'confirmed', 'cancelled')
    DEFAULT 'pending',

    FOREIGN KEY (user_id)
    REFERENCES users(id)
    ON DELETE CASCADE,

    FOREIGN KEY (package_id)
    REFERENCES packages(id)
    ON DELETE SET NULL,

    FOREIGN KEY (hotel_id)
    REFERENCES hotels(id)
    ON DELETE SET NULL
);


-- =========================================
-- 7. CHATBOT FAQ TABLE
-- =========================================

CREATE TABLE IF NOT EXISTS chatbot_faq (
    id INT AUTO_INCREMENT PRIMARY KEY,
    question VARCHAR(255) NOT NULL,
    answer TEXT NOT NULL,
    keywords VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);