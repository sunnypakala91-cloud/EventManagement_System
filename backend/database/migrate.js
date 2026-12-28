const db = require('../db');

async function migrate() {
    console.log('Verifying / safely updating extension tables...');

    // 1. Favorites table
    await db.query(`
        CREATE TABLE IF NOT EXISTS favorites (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            item_type VARCHAR(50) NOT NULL,
            item_id INT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY user_item_fav (user_id, item_type, item_id),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    `);

    // 2. Reviews table
    await db.query(`
        CREATE TABLE IF NOT EXISTS reviews (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            item_type VARCHAR(50) NOT NULL,
            item_id INT NOT NULL,
            rating DECIMAL(2,1) NOT NULL,
            comment TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    `);

    // 3. Saved Itineraries table
    await db.query(`
        CREATE TABLE IF NOT EXISTS itineraries (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            destination VARCHAR(150) NOT NULL,
            start_date DATE NULL,
            end_date DATE NULL,
            budget DECIMAL(10,2) NULL,
            travelers INT DEFAULT 1,
            travel_style VARCHAR(50) NULL,
            itinerary_data JSON NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    `);

    console.log('✅ Safe extension tables successfully verified/created!');
    process.exit(0);
}

migrate().catch(err => {
    console.error('Migration error:', err.message);
    process.exit(1);
});
