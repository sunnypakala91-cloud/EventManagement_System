# 🎓 PBR VITS College Event Management System

An integrated, full-stack web application developed for **PBR Visvodaya Institute of Technology & Science (PBR VITS)**. This system provides a unified platform where students can discover, register, and participate in campus events, while administrators can oversee event operations, attendee rosters, announcements, feedback, and institutional reports.

---

## 📌 Project Overview

- **Institution:** PBR Visvodaya Institute of Technology & Science (PBR VITS), Kavali, Andhra Pradesh
- **Project Title:** PBR VITS College Event Management System
- **Academic Context:** B.Tech Mini Project / Demonstration System
- **Architecture:** Client-Server Architecture (REST API Backend + Responsive HTML5/Bootstrap Frontend + MySQL Relational Database)

---

## 🚀 Key Features

### 👨‍🎓 Student Portal
- **Student Registration & Authentication:** Secure registration with college email validation, branch selection, and password hashing (`bcryptjs`).
- **Events Catalog:** Real-time event cards showing event category, date, time, campus venue, organizer, live countdown, and available seats.
- **Search & Filters:** Search events by keyword, filter by category (*Technical, Cultural, Sports, Workshop, Seminar, Other*), status, or date (*Upcoming, Today, Past*).
- **Event Details & Seat Availability:** Dynamic seat utilization progress bar, registration deadline checks, and one-click registration.
- **My Registered Events:** Manage personal registrations, view and print official **PBR VITS Event Entry Passes** with verification codes.
- **Registration Cancellation:** Students can cancel active registrations with seat count automatically updated.
- **Campus Announcements Notice Board:** Real-time stream of official college event circulars and notifications.
- **Event Feedback Submission:** Star ratings (1 to 5) and written feedback reviews for attended/registered events.
- **Student Profile:** View and update contact information, branch, academic year, and change passwords.

### 🛡️ Administrator Portal
- **Executive Dashboard:** Live KPI statistics: Total Students, Total Events, Upcoming Events, Total Registrations, Active Notices, and Average Student Rating.
- **Event Management (Full CRUD):**
  - Create new events with name, category, venue, date, time, deadline, quotas, and banner images.
  - Edit existing event schedules, descriptions, and venues.
  - Delete events with confirmation modal (cascading cleanup of registrations & feedback).
- **Participant & Roster Management:**
  - View registered students per event with name, email, branch, year, phone, and registration status.
  - Update registration status between *Confirmed*, *Attended*, and *Cancelled*.
  - Searchable and printable roster view for event coordinators.
- **Students Directory:** Complete registry of enrolled students with department breakdown and registered event counts.
- **Campus Notice Board Management:** Add, edit, and delete college-wide event announcements.
- **Feedback & Quality Reviews:** View student reviews with star ratings and comments filtered by event.
- **Analytics & Institutional Reports:** Event fill rates, category distribution, branch-wise participation metrics, and print-ready summary report.

---

## 💻 Technology Stack

| Layer | Technology | Purpose |
|---|---|---|
| **Frontend** | HTML5, CSS3, JavaScript (ES6+) | Clean, responsive, semantic user interface |
| **Styling & Icons** | Bootstrap 5.3, Bootstrap Icons | Responsive grid, interactive modals, toasts, navbars |
| **Backend** | Node.js, Express 5 | Robust REST API endpoints & static asset serving |
| **Database** | MySQL 8 | Relational database (`pbr_vits_event_management`) with foreign keys & indexes |
| **Authentication**| JSON Web Tokens (JWT), bcryptjs | Secure role-based authorization (Student & Admin) |
| **DB Driver** | `mysql2/promise` | Connection pooling and parameterized SQL queries |

---

## 🗄️ Database Schema (`pbr_vits_event_management`)

```mermaid
erDiagram
    users ||--o{ registrations : registers
    users ||--o{ feedback : submits
    events ||--o{ registrations : has
    events ||--o{ feedback : receives

    users {
        int id PK
        string name
        string email UK
        string password
        string phone
        string department
        string year
        enum role "student, admin"
        timestamp created_at
    }

    events {
        int event_id PK
        string event_name
        enum category "Technical, Cultural, Sports, Workshop, Seminar, Other"
        text description
        date event_date
        time event_time
        string venue
        string organizer
        date registration_deadline
        int max_participants
        string image
        enum status "Upcoming, Ongoing, Completed, Cancelled"
        timestamp created_at
    }

    registrations {
        int registration_id PK
        int event_id FK
        int user_id FK
        timestamp registration_date
        enum status "Confirmed, Cancelled, Attended"
    }

    announcements {
        int announcement_id PK
        string title
        text description
        timestamp created_at
    }

    feedback {
        int feedback_id PK
        int user_id FK
        int event_id FK
        int rating "1 to 5"
        text comments
        timestamp submitted_at
    }
```

---

## 📋 System Prerequisites

- **Node.js** (v18 or higher)
- **npm** (Node Package Manager)
- **MySQL Server** (running locally on port `3306`)

---

## ⚙️ Installation & Setup

### 1. Clone or Open Project Directory
```bash
cd d:/tourism-management-system
```

### 2. Configure Environment (`backend/.env`)
Verify or update MySQL credentials in `backend/.env`:
```env
PORT=5000
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=root
DB_NAME=pbr_vits_event_management
DB_PORT=3306
JWT_SECRET=pbr_vits_college_events_secret_key_2026_super_secure
```

### 3. Install Dependencies
```bash
cd backend
npm install
```

### 4. Seed Database with Sample Data
Run the automated seed script to create the database schema, sample college events, student accounts, and admin credentials:
```bash
npm run seed
```
*(Or from the root directory: `node backend/seed.js`)*

### 5. Start the Application
```bash
npm start
```
*(Or from the root directory: `node backend/server.js`)*

---

## 🌐 Accessing the Application

The Express server serves both the REST API and the frontend client simultaneously:

- **Web Application:** [http://localhost:5000](http://localhost:5000)
- **API Health Check:** [http://localhost:5000/api/health](http://localhost:5000/api/health)

---

## 🔑 Test Login Credentials

For quick evaluation and viva presentations, test credentials can be auto-filled via buttons on the login page:

| Role | Email | Password | Access Rights |
|---|---|---|---|
| **Administrator** | `admin@pbrvits.edu.in` | `admin123` | Full admin control, event CRUD, reports, registrations |
| **Student 1** | `rahul@pbrvits.edu.in` | `student123` | Student portal, registrations, passes, feedback |
| **Student 2** | `sneha@pbrvits.edu.in` | `student123` | Student portal, registrations, passes, feedback |
| **New Student** | Register via `register.html` | Custom | Immediate student access |

---

## 📁 Project Folder Structure

```
d:/tourism-management-system/
├── backend/
│   ├── config/
│   ├── controllers/
│   │   ├── authController.js          # Registration, login, profile, students list
│   │   ├── eventController.js         # Event CRUD, category/status filters, seat counts
│   │   ├── registrationController.js  # Register, attendee roster, cancellation
│   │   ├── announcementController.js  # Notice board CRUD
│   │   ├── feedbackController.js      # Student review submissions & admin viewer
│   │   └── reportController.js        # KPI statistics & institutional analytics
│   ├── middleware/
│   │   └── auth.js                    # JWT verification & role-based route guard
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── eventRoutes.js
│   │   ├── registrationRoutes.js
│   │   ├── announcementRoutes.js
│   │   ├── feedbackRoutes.js
│   │   └── reportRoutes.js
│   ├── db.js                          # MySQL connection pool & auto-init
│   ├── schema.sql                     # Database schema definition
│   ├── seed.js                        # Sample data seeder
│   ├── server.js                      # Express application entry point
│   ├── package.json
│   └── .env
│
├── frontend/
│   ├── css/
│   │   └── style.css                  # PBR VITS institutional theme & styling
│   ├── js/
│   │   ├── api.js                     # Centralized API fetch helper & toast alerts
│   │   ├── auth-guard.js              # Client-side role-based page guard
│   │   └── navbar.js                  # Dynamic header & footer with auth state
│   ├── index.html                     # College portal homepage
│   ├── events.html                    # Events catalog with filters & search
│   ├── event-details.html             # Detailed event view & registration action
│   ├── login.html                     # Role-aware login with quick demo buttons
│   ├── register.html                  # Student registration form
│   ├── announcements.html             # Public notice board
│   ├── about.html                     # About PBR VITS institution & culture
│   ├── contact.html                   # Event coordination cell contacts
│   ├── 404.html                       # Friendly 404 error page
│   ├── student-dashboard.html         # Student metrics & upcoming events
│   ├── my-events.html                 # Registered events & printable entry pass
│   ├── submit-feedback.html           # 5-star rating & review submission
│   ├── student-profile.html           # Academic details & password update
│   ├── admin-dashboard.html           # Administrator executive overview
│   ├── admin-events.html              # Event CRUD datatable & modals
│   ├── admin-registrations.html       # Roster management & attendance status
│   ├── admin-students.html            # Enrolled students directory
│   ├── admin-announcements.html       # Manage college circulars
│   ├── admin-feedback.html            # Student review inspection
│   └── admin-reports.html             # Printable institutional analytics
│
├── package.json                       # Root script shortcuts
└── README.md                          # Complete project documentation
```

---

## 🧪 Verification & Demonstration Walkthrough

During your evaluation or project viva, you can demonstrate the following flows:

1. **Student Registration & Login:**
   - Go to [http://localhost:5000/register.html](http://localhost:5000/register.html).
   - Enter student details (Name, Email, Phone, Branch, Year, Password).
   - Confirm immediate redirect to the student dashboard.
2. **Event Registration:**
   - Browse [http://localhost:5000/events.html](http://localhost:5000/events.html).
   - Filter by *Technical* or search for *"CodeSprint"*.
   - Click **Register**; notice instant seat counter reduction and confirmation toast.
   - Click **View Details**; see that the button now shows "Registered".
3. **Entry Pass & Ticket:**
   - Visit [http://localhost:5000/my-events.html](http://localhost:5000/my-events.html).
   - Click **Pass**; view the official formatted college entry pass with entry code.
4. **Cancellation Flow:**
   - In "My Events", click **Cancel** on an event.
   - Verify that the status updates to *Cancelled* and the available seats on the event page increment back up.
5. **Notice Board & Feedback:**
   - Visit [http://localhost:5000/submit-feedback.html](http://localhost:5000/submit-feedback.html).
   - Choose a registered event, rate 5 stars, write a review, and submit.
6. **Administrator Control:**
   - Log out and log in as Admin (`admin@pbrvits.edu.in` / `admin123`).
   - Notice the updated statistics on [http://localhost:5000/admin-dashboard.html](http://localhost:5000/admin-dashboard.html).
   - Open **Manage Events** and create a new event (*"RoboWars 2026"*).
   - Open **Manage Registrations** to view the student's registration.
   - Open **Feedback Reviews** to inspect the 5-star rating submitted earlier.
   - Open **Reports & Analytics** and click **Print Report** for an official paper summary.
7. **Role-Based Security:**
   - Log in as a student and attempt to navigate directly to `admin-dashboard.html`.
   - The system intercepts the request, blocks unauthorized access, and redirects back to `student-dashboard.html`.

---

## 🔮 Future Enhancements

- QR Code verification scanner for event gates.
- Automated email / SMS confirmation alerts upon event registration.
- Online payment gateway integration for paid national workshops.
- Certificate generator creating downloadable PDF participation certificates.

---

*© 2026 PBR Visvodaya Institute of Technology & Science (PBR VITS). All rights reserved.*
#   E v e n t M a n a g e m e n t _ S y s t e m  
 #   E v e n t M a n a g e m e n t _ S y s t e m  
 #   E v e n t M a n a g e m e n t _ S y s t e m  
 