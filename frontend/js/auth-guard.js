/**
 * PBR VITS Auth Guard
 * Protects pages from unauthorized access based on role
 */

(function () {
    const user = API.getUser();
    const token = API.getToken();
    const currentPath = window.location.pathname.toLowerCase();

    // Check if on an admin page
    const isAdminPage = currentPath.includes("admin-");

    // Check if on a student-only page
    const isStudentPage = currentPath.includes("student-") || 
                          currentPath.includes("my-events") || 
                          currentPath.includes("my-certificates") || 
                          currentPath.includes("submit-feedback");

    if (isAdminPage) {
        if (!token || !user) {
            window.location.replace(`login.html?redirect=${encodeURIComponent(window.location.pathname)}`);
            return;
        }
        if (user.role !== "admin") {
            alert("Access Denied: You do not have administrator privileges.");
            window.location.replace("student-dashboard.html");
            return;
        }
    }

    if (isStudentPage) {
        if (!token || !user) {
            window.location.replace(`login.html?redirect=${encodeURIComponent(window.location.pathname)}`);
            return;
        }
    }
})();

function logoutUser() {
    API.clearSession();
    window.location.href = "login.html";
}

window.logoutUser = logoutUser;
