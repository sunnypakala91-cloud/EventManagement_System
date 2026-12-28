const bcrypt = require("bcryptjs");
const { pool, initDB } = require("./db");

async function seed() {
    try {
        console.log("==> Initializing Database Schema...");
        await initDB();

        console.log("==> Clearing existing sample records...");
        // Disable foreign key checks momentarily for a clean reset
        await pool.query("SET FOREIGN_KEY_CHECKS = 0;");
        await pool.query("TRUNCATE TABLE feedback;");
        await pool.query("TRUNCATE TABLE registrations;");
        await pool.query("TRUNCATE TABLE announcements;");
        await pool.query("TRUNCATE TABLE events;");
        await pool.query("TRUNCATE TABLE users;");
        await pool.query("SET FOREIGN_KEY_CHECKS = 1;");

        console.log("==> Seeding Users...");
        const adminPass = await bcrypt.hash("admin123", 10);
        const studentPass = await bcrypt.hash("student123", 10);

        const usersData = [
            ["PBR VITS Event Admin", "admin@pbrvits.edu.in", adminPass, "9876543210", "Administration", "Staff", "admin"],
            ["Rahul Sharma", "rahul@pbrvits.edu.in", studentPass, "9848012345", "Computer Science & Engineering", "3rd Year", "student"],
            ["Sneha Reddy", "sneha@pbrvits.edu.in", studentPass, "9848054321", "Electronics & Communication", "4th Year", "student"],
            ["Arun Kumar", "arun@pbrvits.edu.in", studentPass, "9848098765", "Electrical & Electronics", "2nd Year", "student"],
            ["Pooja Varma", "pooja@pbrvits.edu.in", studentPass, "9848077788", "Artificial Intelligence & Data Science", "3rd Year", "student"],
            ["Kiran Teja", "kiran@pbrvits.edu.in", studentPass, "9848066655", "Mechanical Engineering", "1st Year", "student"]
        ];

        for (const u of usersData) {
            await pool.query(
                `INSERT INTO users (name, email, password, phone, department, year, role) VALUES (?, ?, ?, ?, ?, ?, ?)`,
                u
            );
        }

        console.log("==> Seeding Events...");
        const eventsData = [
            [
                "TechnoVITS 2026 - National Technical Symposium",
                "Technical",
                "Annual flagship national symposium of PBR VITS featuring paper presentations, project expos, robo races, and circuit design hackathons. Win certificates and cash prizes worth ₹50,000.",
                "2026-10-15",
                "09:30:00",
                "Dr. A.P.J. Abdul Kalam Auditorium, Block-A",
                "Department of CSE & IEEE Student Branch",
                "2026-10-12",
                150,
                "https://images.unsplash.com/photo-1540575467063-178a50c2df87?w=800&auto=format&fit=crop&q=80",
                "Upcoming"
            ],
            [
                "CodeSprint 2026 - Algorithmic Coding Challenge",
                "Technical",
                "Test your data structures and algorithm problem-solving skills in this high-intensity speed coding showdown. Individual participation with problems ranging from beginner to competitive level.",
                "2026-10-22",
                "14:00:00",
                "Advanced Computing Lab 3, CSE Block",
                "PBR VITS Coding Club",
                "2026-10-20",
                80,
                "https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=800&auto=format&fit=crop&q=80",
                "Upcoming"
            ],
            [
                "Tarang 2026 - Annual Cultural Extravaganza",
                "Cultural",
                "Celebrate talent, music, drama, fashion, and traditional dance at the grand annual cultural festival of PBR VITS. Inter-departmental dance battles, acoustic bands, and celebrity guests.",
                "2026-11-05",
                "17:00:00",
                "PBR VITS Open Air Theatre (OAT)",
                "Student Affairs & Cultural Committee",
                "2026-10-30",
                300,
                "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=80",
                "Upcoming"
            ],
            [
                "PBR VITS Annual Inter-College Sports Meet",
                "Sports",
                "Compete in cricket, volleyball, basketball, badminton, table tennis, and athletics. Fostering teamwork, endurance, and true sporting spirit across colleges.",
                "2026-11-12",
                "08:30:00",
                "College Sports Pavilion & Main Grounds",
                "Department of Physical Education",
                "2026-11-08",
                200,
                "https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=800&auto=format&fit=crop&q=80",
                "Upcoming"
            ],
            [
                "Hands-on AI & Machine Learning Workshop",
                "Workshop",
                "Two-day intensive hands-on workshop on generative AI, deep neural networks, and computer vision with Python and PyTorch. Bring your own laptop. Certificates provided.",
                "2026-10-28",
                "10:00:00",
                "Seminar Hall 2, ECE Department",
                "AI & Data Science Department",
                "2026-10-25",
                60,
                "https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=800&auto=format&fit=crop&q=80",
                "Upcoming"
            ],
            [
                "Full Stack Web Trends Seminar 2026",
                "Seminar",
                "Industry leaders discuss modern microservices, cloud-native deployments, React/Node architectures, and technical hiring trends for upcoming software engineering graduates.",
                "2026-09-15",
                "11:00:00",
                "Mechanical Seminar Hall",
                "Training & Placement Cell",
                "2026-09-12",
                120,
                "https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=800&auto=format&fit=crop&q=80",
                "Completed"
            ]
        ];

        for (const e of eventsData) {
            await pool.query(
                `INSERT INTO events 
                (event_name, category, description, event_date, event_time, venue, organizer, registration_deadline, max_participants, image, status) 
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                e
            );
        }

        console.log("==> Seeding Registrations...");
        // Fetch user IDs
        const [users] = await pool.query("SELECT id, email FROM users");
        const userMap = {};
        users.forEach(u => userMap[u.email] = u.id);

        // Fetch event IDs
        const [events] = await pool.query("SELECT event_id, event_name FROM events ORDER BY event_id ASC");

        // Rahul (userMap['rahul@pbrvits.edu.in']) registers for TechnoVITS (events[0]) and Web Trends (events[5])
        // Sneha registers for TechnoVITS (events[0]) and Tarang (events[2])
        // Arun registers for CodeSprint (events[1]) and Sports (events[3])
        // Pooja registers for AI Workshop (events[4])
        const registrationsData = [
            [events[0].event_id, userMap["rahul@pbrvits.edu.in"], "Confirmed"],
            [events[5].event_id, userMap["rahul@pbrvits.edu.in"], "Attended"],
            [events[0].event_id, userMap["sneha@pbrvits.edu.in"], "Confirmed"],
            [events[2].event_id, userMap["sneha@pbrvits.edu.in"], "Confirmed"],
            [events[1].event_id, userMap["arun@pbrvits.edu.in"], "Confirmed"],
            [events[3].event_id, userMap["arun@pbrvits.edu.in"], "Confirmed"],
            [events[4].event_id, userMap["pooja@pbrvits.edu.in"], "Confirmed"]
        ];

        for (const r of registrationsData) {
            await pool.query(
                `INSERT INTO registrations (event_id, user_id, status) VALUES (?, ?, ?)`,
                r
            );
        }

        console.log("==> Seeding Announcements...");
        const announcementsData = [
            [
                "Welcome to PBR VITS Event Portal 2026-27",
                "Welcome all students to the unified college event management platform! Check out upcoming national symposiums, hackathons, and sports events. Register early before seats fill up."
            ],
            [
                "Registrations Open for TechnoVITS 2026",
                "Registrations for TechnoVITS 2026 National Level Technical Symposium are now officially live. Exciting events in paper presentation, coding, robotics, and cash prizes worth ₹50,000 await you."
            ],
            [
                "Cultural Committee Auditions for Tarang 2026",
                "Auditions for anchors, dancers, music bands, and event volunteers for Tarang 2026 Cultural Fest will be held in the Open Air Theatre this coming Friday at 4:00 PM."
            ]
        ];

        for (const a of announcementsData) {
            await pool.query(
                `INSERT INTO announcements (title, description) VALUES (?, ?)`,
                a
            );
        }

        console.log("==> Seeding Feedback...");
        const feedbackData = [
            [
                userMap["rahul@pbrvits.edu.in"],
                events[5].event_id,
                5,
                "Outstanding insights from industry experts. The practical tips on cloud-native deployments and system design were top-notch!"
            ],
            [
                userMap["sneha@pbrvits.edu.in"],
                events[5].event_id,
                4,
                "Very informative session organized by the Training & Placement Cell. Looking forward to more hands-on sessions."
            ]
        ];

        for (const f of feedbackData) {
            await pool.query(
                `INSERT INTO feedback (user_id, event_id, rating, comments) VALUES (?, ?, ?, ?)`,
                f
            );
        }

        console.log("=================================================");
        console.log("✔ PBR VITS DATABASE SEEDED SUCCESSFULLY!");
        console.log("=================================================");
        console.log("Sample Login Credentials:");
        console.log("  [Admin]   Email: admin@pbrvits.edu.in | Password: admin123");
        console.log("  [Student] Email: rahul@pbrvits.edu.in | Password: student123");
        console.log("  [Student] Email: sneha@pbrvits.edu.in | Password: student123");
        console.log("=================================================");
        process.exit(0);
    } catch (err) {
        console.error("Seeding failed:", err);
        process.exit(1);
    }
}

seed();
