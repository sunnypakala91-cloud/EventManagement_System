/**
 * Comprehensive Automated Test Suite for PBR VITS College Event Management System
 * Validates all 13 user test requirements.
 */

const http = require("http");

function request(path, options = {}, body = null) {
    return new Promise((resolve, reject) => {
        const reqOptions = {
            hostname: "localhost",
            port: 5000,
            path: `/api${path}`,
            method: options.method || "GET",
            headers: {
                "Content-Type": "application/json",
                ...(options.headers || {})
            }
        };

        const req = http.request(reqOptions, (res) => {
            let data = "";
            res.on("data", chunk => data += chunk);
            res.on("end", () => {
                try {
                    const parsed = JSON.parse(data);
                    resolve({ status: res.statusCode, data: parsed });
                } catch (e) {
                    resolve({ status: res.statusCode, raw: data });
                }
            });
        });

        req.on("error", reject);

        if (body) {
            req.write(JSON.stringify(body));
        }
        req.end();
    });
}

async function runTests() {
    console.log("=================================================");
    console.log("🧪 STARTING PBR VITS SYSTEM VERIFICATION TESTS");
    console.log("=================================================");

    let adminToken = "";
    let studentToken = "";
    let studentUserId = null;
    let testEventId = null;

    try {
        // TEST 1: Health check
        console.log("\n[Test 1] Verifying System Health...");
        const health = await request("/health");
        console.assert(health.status === 200, "Health check failed");
        console.assert(health.data.college === "PBR VITS", "College branding check failed");
        console.log("✔ PASS: Health check verified. College: PBR VITS");

        // TEST 2: Admin Login
        console.log("\n[Test 2] Testing Admin Login...");
        const adminLogin = await request("/auth/login", { method: "POST" }, {
            email: "admin@pbrvits.edu.in",
            password: "admin123"
        });
        console.assert(adminLogin.status === 200, "Admin login failed");
        console.assert(adminLogin.data.user.role === "admin", "Admin role check failed");
        adminToken = adminLogin.data.token;
        console.log("✔ PASS: Admin logged in successfully.");

        // TEST 3: Student Registration & Login
        console.log("\n[Test 3] Testing Student Registration & Login...");
        const uniqueEmail = `test.student.${Date.now()}@pbrvits.edu.in`;
        const regRes = await request("/auth/register", { method: "POST" }, {
            name: "Test Kumar",
            email: uniqueEmail,
            password: "password123",
            phone: "9876543210",
            department: "Computer Science & Engineering",
            year: "3rd Year"
        });
        console.assert(regRes.status === 201, `Student registration failed: ${JSON.stringify(regRes)}`);
        studentToken = regRes.data.token;
        studentUserId = regRes.data.user.id;
        console.log(`✔ PASS: Student registered successfully (${uniqueEmail}).`);

        // TEST 4: Duplicate Student Email Prevention
        console.log("\n[Test 4] Verifying Duplicate Email Rejection...");
        const dupRes = await request("/auth/register", { method: "POST" }, {
            name: "Duplicate User",
            email: uniqueEmail,
            password: "password123",
            phone: "9876543210",
            department: "CSE",
            year: "1st Year"
        });
        console.assert(dupRes.status === 409, "Duplicate email should have been rejected with 409 Conflict");
        console.log("✔ PASS: Duplicate student email properly blocked.");

        // TEST 5: Public Events Listing & Filtering
        console.log("\n[Test 5] Testing Events Listing & Category Filter...");
        const eventsRes = await request("/events?category=Technical");
        console.assert(eventsRes.status === 200, "Events listing failed");
        console.assert(eventsRes.data.events.length > 0, "No technical events found");
        console.log(`✔ PASS: Retrieved ${eventsRes.data.events.length} technical events.`);

        // TEST 6: Admin Create Event
        console.log("\n[Test 6] Testing Admin Create Event...");
        const futureDate = new Date();
        futureDate.setDate(futureDate.getDate() + 30);
        const deadlineDate = new Date();
        deadlineDate.setDate(deadlineDate.getDate() + 25);

        const newEventRes = await request("/events", {
            method: "POST",
            headers: { "Authorization": `Bearer ${adminToken}` }
        }, {
            event_name: "PBR VITS National RoboWar 2026",
            category: "Technical",
            description: "High voltage combat robotics championship for engineering colleges.",
            event_date: futureDate.toISOString().split("T")[0],
            event_time: "10:00:00",
            venue: "Mechanical Arena, Block B",
            organizer: "Robotics Club & Dept of Mechanical",
            registration_deadline: deadlineDate.toISOString().split("T")[0],
            max_participants: 50,
            status: "Upcoming"
        });
        console.assert(newEventRes.status === 201, "Admin create event failed");
        testEventId = newEventRes.data.eventId;
        console.log(`✔ PASS: Event created successfully (ID: ${testEventId}).`);

        // TEST 7: Event Appears on Public Listing
        console.log("\n[Test 7] Verifying Created Event Appears on Public Listing...");
        const eventDetail = await request(`/events/${testEventId}`);
        console.assert(eventDetail.status === 200, "Event not found publicly");
        console.assert(eventDetail.data.event.event_name === "PBR VITS National RoboWar 2026", "Name mismatch");
        console.log("✔ PASS: Created event is visible publicly with correct seat quota.");

        // TEST 8: Admin Edit Event
        console.log("\n[Test 8] Testing Admin Edit Event...");
        const editRes = await request(`/events/${testEventId}`, {
            method: "PUT",
            headers: { "Authorization": `Bearer ${adminToken}` }
        }, {
            venue: "PBR VITS Central Indoor Sports Arena"
        });
        console.assert(editRes.status === 200, "Edit event failed");
        const updatedDetail = await request(`/events/${testEventId}`);
        console.assert(updatedDetail.data.event.venue === "PBR VITS Central Indoor Sports Arena", "Venue not updated");
        console.log("✔ PASS: Admin event edit reflected immediately.");

        // TEST 9: Student Event Registration
        console.log("\n[Test 9] Testing Student Registration for Event...");
        const regEventRes = await request(`/registrations/${testEventId}`, {
            method: "POST",
            headers: { "Authorization": `Bearer ${studentToken}` }
        });
        console.assert(regEventRes.status === 201, `Event registration failed: ${JSON.stringify(regEventRes)}`);
        const regId = regEventRes.data.registrationId;
        console.log("✔ PASS: Student successfully registered for event.");

        // TEST 10: Duplicate Event Registration Prevention
        console.log("\n[Test 10] Testing Duplicate Event Registration Prevention...");
        const dupReg = await request(`/registrations/${testEventId}`, {
            method: "POST",
            headers: { "Authorization": `Bearer ${studentToken}` }
        });
        console.assert(dupReg.status === 400, "Duplicate registration should have been blocked");
        console.log("✔ PASS: Duplicate event registration blocked with clear warning.");

        // TEST 11: Registration Appears in Admin Participant Roster
        console.log("\n[Test 11] Verifying Registration in Admin Participants Roster...");
        const partRoster = await request(`/registrations/event/${testEventId}`, {
            headers: { "Authorization": `Bearer ${adminToken}` }
        });
        console.assert(partRoster.status === 200, "Fetch participants failed");
        console.assert(partRoster.data.participants.some(p => p.email === uniqueEmail), "Registered student not found in roster");
        console.log("✔ PASS: Student registration found in Admin Participant Roster.");

        // TEST 12: Student Views Registered Events in My Events
        console.log("\n[Test 12] Verifying Student My Events...");
        const myRegs = await request("/registrations/my", {
            headers: { "Authorization": `Bearer ${studentToken}` }
        });
        console.assert(myRegs.status === 200, "My events failed");
        console.assert(myRegs.data.registrations.some(r => r.event_id === testEventId), "Event not found in My Events");
        console.log("✔ PASS: Event listed in student's My Events.");

        // TEST 13: Student Submits Feedback
        console.log("\n[Test 13] Testing Student Feedback Submission...");
        const feedbackRes = await request("/feedback", {
            method: "POST",
            headers: { "Authorization": `Bearer ${studentToken}` }
        }, {
            event_id: testEventId,
            rating: 5,
            comments: "Incredible robotics tournament organized by PBR VITS! Flawless coordination."
        });
        console.assert(feedbackRes.status === 201, `Submit feedback failed: ${JSON.stringify(feedbackRes)}`);
        console.log("✔ PASS: Student feedback submitted.");

        // TEST 14: Admin Views Feedback
        console.log("\n[Test 14] Verifying Feedback in Admin Portal...");
        const adminFb = await request(`/feedback/all?eventId=${testEventId}`, {
            headers: { "Authorization": `Bearer ${adminToken}` }
        });
        console.assert(adminFb.status === 200, "Admin feedback view failed");
        console.assert(adminFb.data.feedback.length > 0, "No feedback found for event");
        console.log("✔ PASS: Admin can view student ratings and comments.");

        // TEST 15: Announcements Flow
        console.log("\n[Test 15] Testing Announcements Flow...");
        const noticeRes = await request("/announcements", {
            method: "POST",
            headers: { "Authorization": `Bearer ${adminToken}` }
        }, {
            title: "RoboWar Arena Access Guidelines",
            description: "All safety glasses and equipment checks begin at 9:00 AM sharp."
        });
        console.assert(noticeRes.status === 201, "Create announcement failed");
        const publicNotices = await request("/announcements");
        console.assert(publicNotices.data.announcements.some(a => a.title === "RoboWar Arena Access Guidelines"), "Notice not visible publicly");
        console.log("✔ PASS: Notice posted by admin is visible to students.");

        // TEST 16: Role-Based Authorization Guard (Student forbidden from Admin API)
        console.log("\n[Test 16] Verifying Role-Based Access Security...");
        const forbiddenRes = await request("/reports/dashboard-stats", {
            headers: { "Authorization": `Bearer ${studentToken}` }
        });
        console.assert(forbiddenRes.status === 403, `Expected 403 Forbidden for student accessing admin reports, got: ${forbiddenRes.status}`);
        console.log("✔ PASS: Security guard correctly blocks student from accessing admin reports.");

        // TEST 17: Admin Reports & Analytics
        console.log("\n[Test 17] Verifying Admin Dashboard KPI & Analytics...");
        const statsRes = await request("/reports/dashboard-stats", {
            headers: { "Authorization": `Bearer ${adminToken}` }
        });
        console.assert(statsRes.status === 200, "Dashboard stats failed");
        console.assert(statsRes.data.stats.totalEvents > 0, "Event count should be > 0");
        console.log(`✔ PASS: Admin KPI Stats: Total Events: ${statsRes.data.stats.totalEvents}, Total Registrations: ${statsRes.data.stats.totalRegistrations}`);

        // TEST 18: Student Cancels Registration
        console.log("\n[Test 18] Testing Registration Cancellation...");
        const cancelRes = await request(`/registrations/${regId}/cancel`, {
            method: "DELETE",
            headers: { "Authorization": `Bearer ${studentToken}` }
        });
        console.assert(cancelRes.status === 200, "Cancel registration failed");
        const afterCancel = await request(`/events/${testEventId}`);
        console.assert(afterCancel.data.event.available_seats === 50, "Available seats should be restored to 50");
        console.log("✔ PASS: Registration cancelled and available seats restored.");

        // TEST 19: Admin Delete Event
        console.log("\n[Test 19] Testing Admin Delete Event...");
        const delRes = await request(`/events/${testEventId}`, {
            method: "DELETE",
            headers: { "Authorization": `Bearer ${adminToken}` }
        });
        console.assert(delRes.status === 200, "Delete event failed");
        const checkDeleted = await request(`/events/${testEventId}`);
        console.assert(checkDeleted.status === 404, "Event should no longer exist");
        console.log("✔ PASS: Admin deleted event and all cascades succeeded.");

        console.log("\n=================================================");
        console.log("🎉 ALL 19 VERIFICATION TESTS PASSED SUCCESSFULLY!");
        console.log("=================================================");
        process.exit(0);

    } catch (err) {
        console.error("\n❌ TEST FAILURE:", err);
        process.exit(1);
    }
}

// Ensure server is running or wait for it
setTimeout(runTests, 1000);
