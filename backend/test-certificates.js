/**
 * Automated Test Suite for the Digital Certificates module.
 * Requires the server to be running: node server.js
 *
 * Covers the required workflow and security checks:
 *  - admin login, event selection, eligible student listing
 *  - single + bulk issuance, duplicate prevention
 *  - PDF download (admin + owner), IDOR protection
 *  - student listing, revocation, RBAC (student cannot issue/revoke)
 *  - invalid IDs and unauthenticated requests
 *  - existing features unaffected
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
            const chunks = [];
            res.on("data", chunk => chunks.push(chunk));
            res.on("end", () => {
                const buffer = Buffer.concat(chunks);
                const isJson = (res.headers["content-type"] || "").includes("application/json");
                if (isJson) {
                    try {
                        resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(buffer.toString("utf8")) });
                    } catch (e) {
                        resolve({ status: res.statusCode, headers: res.headers, raw: buffer.toString("utf8") });
                    }
                } else {
                    resolve({ status: res.statusCode, headers: res.headers, buffer });
                }
            });
        });

        req.on("error", reject);
        if (body) req.write(JSON.stringify(body));
        req.end();
    });
}

let passed = 0;
let failed = 0;

function check(condition, label, detail) {
    if (condition) {
        passed++;
        console.log(`  PASS: ${label}`);
    } else {
        failed++;
        console.log(`  FAIL: ${label}${detail ? " -> " + detail : ""}`);
    }
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function run() {
    console.log("==========================================================");
    console.log("   PBR VITS DIGITAL CERTIFICATES - VERIFICATION TESTS");
    console.log("==========================================================");

    let adminToken = "", rahulToken = "", snehaToken = "";
    let rahulId = null, snehaId = null;

    // ---- Auth ----
    console.log("\n[Auth] Admin login...");
    const adminLogin = await request("/auth/login", { method: "POST" }, { email: "admin@pbrvits.edu.in", password: "admin123" });
    check(adminLogin.status === 200 && adminLogin.data.token, "Admin login succeeds");
    adminToken = adminLogin.data.token;

    console.log("[Auth] Student login (Rahul)...");
    const rahulLogin = await request("/auth/login", { method: "POST" }, { email: "rahul@pbrvits.edu.in", password: "student123" });
    check(rahulLogin.status === 200 && rahulLogin.data.token, "Student (Rahul) login succeeds");
    rahulToken = rahulLogin.data.token;
    rahulId = rahulLogin.data.user && rahulLogin.data.user.id;

    const snehaLogin = await request("/auth/login", { method: "POST" }, { email: "sneha@pbrvits.edu.in", password: "student123" });
    snehaToken = snehaLogin.data && snehaLogin.data.token;
    snehaId = snehaLogin.data && snehaLogin.data.user && snehaLogin.data.user.id;
    check(!!snehaToken, "Student (Sneha) login succeeds (for IDOR test)");

    // ---- Admin events list ----
    console.log("\n[Admin] List events for certificate issuance...");
    const eventsRes = await request("/certificates/admin/events", { headers: auth(adminToken) });
    check(eventsRes.status === 200 && Array.isArray(eventsRes.data.events), "Admin can list events with eligibility stats");
    const events = eventsRes.data.events || [];

    // ---- Find an event/student pair without a certificate ----
    let targetEvent = null, targetStudent = null;
    let bulkEvent = null, bulkCandidates = [];
    for (const ev of events) {
        const studentsRes = await request(`/certificates/admin/events/${ev.event_id}/students`, { headers: auth(adminToken) });
        const students = (studentsRes.data && studentsRes.data.students) || [];
        const uncertified = students.filter(s => !s.has_certificate);
        if (!targetStudent && uncertified.length > 0) {
            targetEvent = ev;
            targetStudent = uncertified[0];
        }
        if (bulkCandidates.length === 0 && students.length >= 1) {
            bulkEvent = ev;
            bulkCandidates = students;
        }
        if (targetStudent && bulkCandidates.length) break;
    }

    check(!!targetEvent && !!targetStudent, "Found an eligible event/student pair", targetEvent ? targetEvent.event_name : "none");
    check((await request(`/certificates/admin/events/${events[0] ? events[0].event_id : 1}/students`, { headers: auth(adminToken) })).data.eligibility_basis === "registration",
        "Eligibility is explicitly labelled as registration-based");

    // Verify no cancelled registrations appear as eligible
    const eligibilityCheck = await request(`/certificates/admin/events/${targetEvent.event_id}/students`, { headers: auth(adminToken) });
    const allEligible = (eligibilityCheck.data.students || []);
    check(allEligible.every(s => ["Confirmed", "Attended"].includes(s.registration_status)),
        "Eligible list excludes cancelled registrations");

    // ---- Single issuance ----
    console.log("\n[Admin] Issue a single certificate...");
    const issueRes = await request("/certificates/admin/issue", { method: "POST", headers: auth(adminToken) }, {
        eventId: targetEvent.event_id,
        studentId: targetStudent.student_id
    });
    check(issueRes.status === 201 && issueRes.data.certificate, "Certificate issued successfully", JSON.stringify(issueRes.data));
    const certId = issueRes.data.certificate && issueRes.data.certificate.id;
    const certNumber = issueRes.data.certificate && issueRes.data.certificate.certificate_number;
    check(!!certNumber && certNumber.startsWith("PBRVITS/CERT/"), "Certificate number generated", certNumber);

    // ---- Duplicate prevention ----
    const dupRes = await request("/certificates/admin/issue", { method: "POST", headers: auth(adminToken) }, {
        eventId: targetEvent.event_id,
        studentId: targetStudent.student_id
    });
    check(dupRes.status === 409, "Duplicate issuance prevented (409)", `got ${dupRes.status}`);

    // ---- PDF download ----
    console.log("\n[Admin] Download PDF...");
    const dlAdmin = await request(`/certificates/${certId}/download`, { headers: auth(adminToken) });
    check(dlAdmin.status === 200 && (dlAdmin.headers["content-type"] || "").includes("application/pdf"), "Admin can download PDF");
    check(dlAdmin.buffer && dlAdmin.buffer.length > 1000 && dlAdmin.buffer.slice(0, 5).toString() === "%PDF-", "Downloaded file is a valid PDF", dlAdmin.buffer ? dlAdmin.buffer.slice(0, 5).toString() : "no buffer");

    // ---- Owner download ----
    const ownerToken = targetStudent.student_id === rahulId ? rahulToken : snehaToken;
    const dlOwner = await request(`/certificates/${certId}/download`, { headers: auth(ownerToken) });
    check(dlOwner.status === 200, "Owning student can download own PDF", `got ${dlOwner.status}`);

    // ---- IDOR ----
    const idorToken = targetStudent.student_id === rahulId ? snehaToken : rahulToken;
    const dlIdor = await request(`/certificates/${certId}/download`, { headers: auth(idorToken) });
    check(dlIdor.status === 403, "Another student cannot access the certificate (IDOR blocked)", `got ${dlIdor.status}`);

    // ---- Student listing ----
    console.log("\n[Student] View own certificates...");
    const myCerts = await request("/certificates/my-certificates", { headers: auth(ownerToken) });
    check(myCerts.status === 200 && Array.isArray(myCerts.data.certificates), "Student can list own certificates");
    check((myCerts.data.certificates || []).some(c => c.id === certId), "Issued certificate appears for the owning student");

    // ---- RBAC ----
    console.log("\n[Security] Role enforcement...");
    const studentIssue = await request("/certificates/admin/issue", { method: "POST", headers: auth(rahulToken) }, { eventId: targetEvent.event_id, studentId: rahulId });
    check(studentIssue.status === 403, "Student cannot issue certificates", `got ${studentIssue.status}`);
    const studentRevoke = await request(`/certificates/admin/${certId}/revoke`, { method: "PATCH", headers: auth(rahulToken) }, { reason: "unauthorized attempt" });
    check(studentRevoke.status === 403, "Student cannot revoke certificates", `got ${studentRevoke.status}`);

    // ---- Invalid IDs / unauthenticated ----
    const badId = await request("/certificates/99999999/download", { headers: auth(adminToken) });
    check(badId.status === 404, "Invalid certificate id returns 404", `got ${badId.status}`);
    const noAuth = await request(`/certificates/${certId}/download`);
    check(noAuth.status === 401, "Unauthenticated download rejected (401)", `got ${noAuth.status}`);
    const badIssue = await request("/certificates/admin/issue", { method: "POST", headers: auth(adminToken) }, { eventId: targetEvent.event_id, studentId: 99999999 });
    check([400, 404].includes(badIssue.status), "Invalid student id rejected", `got ${badIssue.status}`);

    // ---- Bulk issuance ----
    if (bulkEvent) {
        console.log("\n[Admin] Bulk issuance...");
        const uncertifiedIds = bulkCandidates.filter(s => !s.has_certificate).map(s => s.student_id).slice(0, 3);
        if (uncertifiedIds.length === 0) {
            console.log("  SKIP: no uncertified students remain for bulk test");
        } else {
            const bulkRes = await request("/certificates/admin/issue-bulk", { method: "POST", headers: auth(adminToken) }, {
                eventId: bulkEvent.event_id,
                studentIds: uncertifiedIds
            });
            check(bulkRes.status === 201 && bulkRes.data.issuedCount === uncertifiedIds.length, "Bulk issuance creates one certificate per selected student", JSON.stringify(bulkRes.data));
            const bulkAgain = await request("/certificates/admin/issue-bulk", { method: "POST", headers: auth(adminToken) }, {
                eventId: bulkEvent.event_id,
                studentIds: uncertifiedIds
            });
            check(bulkAgain.status === 201 && bulkAgain.data.issuedCount === 0 && bulkAgain.data.skippedCount === uncertifiedIds.length,
                "Re-running bulk issuance skips duplicates", JSON.stringify(bulkAgain.data));
        }
    }

    // ---- Revocation ----
    console.log("\n[Admin] Revoke certificate...");
    const revokeRes = await request(`/certificates/admin/${certId}/revoke`, { method: "PATCH", headers: auth(adminToken) }, { reason: "Testing revocation audit trail" });
    check(revokeRes.status === 200, "Admin can revoke a certificate", `got ${revokeRes.status}`);
    const revokeAgain = await request(`/certificates/admin/${certId}/revoke`, { method: "PATCH", headers: auth(adminToken) }, { reason: "second attempt" });
    check(revokeAgain.status === 400, "Double revocation rejected", `got ${revokeAgain.status}`);
    const revokeNoReason = await request(`/certificates/admin/${certId + 1000}/revoke`, { method: "PATCH", headers: auth(adminToken) }, { reason: "" });
    check(revokeNoReason.status === 400, "Revocation requires a reason", `got ${revokeNoReason.status}`);

    const revokedList = await request("/certificates/my-certificates?status=revoked", { headers: auth(ownerToken) });
    check((revokedList.data.certificates || []).some(c => c.id === certId && c.status === "revoked"), "Revoked certificate is shown as revoked to the student");

    // ---- Stats ----
    const statsRes = await request("/certificates/admin/stats", { headers: auth(adminToken) });
    check(statsRes.status === 200 && typeof statsRes.data.stats.total === "number" && statsRes.data.stats.total >= 1, "Admin certificate statistics available");

    // ---- Existing features regression ----
    console.log("\n[Regression] Existing features still work...");
    check((await request("/health")).status === 200, "Health endpoint OK");
    check((await request("/events")).status === 200, "Public events endpoint OK");
    check((await request("/announcements")).status === 200, "Announcements endpoint OK");
    check((await request("/reports/dashboard-stats", { headers: auth(adminToken) })).status === 200, "Admin dashboard stats OK");
    check((await request("/registrations/my", { headers: auth(rahulToken) })).status === 200, "Student registrations endpoint OK");

    console.log("\n==========================================================");
    console.log(`   RESULTS: ${passed} passed, ${failed} failed`);
    console.log("==========================================================");
    process.exit(failed === 0 ? 0 : 1);
}

run().catch(err => {
    console.error("Test run crashed:", err);
    process.exit(1);
});
