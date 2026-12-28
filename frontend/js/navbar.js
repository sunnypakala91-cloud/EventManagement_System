/**
 * PBR VITS Global Navbar and Footer Renderer
 */

document.addEventListener("DOMContentLoaded", () => {
    renderNavbar();
    renderFooter();
});

function renderNavbar() {
    const navPlaceholder = document.getElementById("pbr-nav-placeholder");
    if (!navPlaceholder) return;

    const user = API.getUser();
    const currentPath = window.location.pathname.toLowerCase();

    const isCurrent = (page) => currentPath.endsWith(page.toLowerCase()) ? "active" : "";

    let authLinksHtml = "";

    if (user) {
        const dashboardUrl = user.role === "admin" ? "admin-dashboard.html" : "student-dashboard.html";
        const roleBadge = user.role === "admin" 
            ? `<span class="badge bg-danger ms-1">Admin</span>` 
            : `<span class="badge bg-gold text-dark ms-1">Student</span>`;

        authLinksHtml = `
            <li class="nav-item dropdown">
                <a class="nav-link dropdown-toggle user-pill" href="#" id="userDropdown" role="button" data-bs-toggle="dropdown" aria-expanded="false">
                    <div class="user-avatar-circle">${user.name.charAt(0).toUpperCase()}</div>
                    <span>${user.name.split(" ")[0]}</span>
                    ${roleBadge}
                </a>
                <ul class="dropdown-menu dropdown-menu-end shadow-sm border-0" aria-labelledby="userDropdown">
                    <li class="px-3 py-2 border-bottom">
                        <div class="fw-bold text-dark small">${user.name}</div>
                        <div class="text-muted smaller" style="font-size: 0.75rem;">${user.email}</div>
                    </li>
                    <li><a class="dropdown-item py-2" href="${dashboardUrl}"><i class="bi bi-speedometer2 me-2 text-primary"></i>Dashboard</a></li>
                    ${user.role === "student" ? `
                        <li><a class="dropdown-item py-2" href="my-events.html"><i class="bi bi-calendar-check me-2 text-success"></i>My Events</a></li>
                        <li><a class="dropdown-item py-2" href="my-certificates.html"><i class="bi bi-patch-check me-2 text-warning"></i>My Certificates</a></li>
                        <li><a class="dropdown-item py-2" href="student-profile.html"><i class="bi bi-person me-2 text-info"></i>My Profile</a></li>
                    ` : `
                        <li><a class="dropdown-item py-2" href="admin-events.html"><i class="bi bi-calendar-plus me-2 text-primary"></i>Manage Events</a></li>
                        <li><a class="dropdown-item py-2" href="admin-certificates.html"><i class="bi bi-patch-check me-2 text-warning"></i>Digital Certificates</a></li>
                        <li><a class="dropdown-item py-2" href="admin-reports.html"><i class="bi bi-bar-chart me-2 text-success"></i>Reports</a></li>
                    `}
                    <li><hr class="dropdown-divider"></li>
                    <li><a class="dropdown-item py-2 text-danger" href="javascript:void(0)" onclick="logoutUser()"><i class="bi bi-box-arrow-right me-2"></i>Logout</a></li>
                </ul>
            </li>
        `;
    } else {
        authLinksHtml = `
            <li class="nav-item ms-lg-2">
                <a class="nav-link pbr-nav-link ${isCurrent("login.html")}" href="login.html">
                    <i class="bi bi-box-arrow-in-right me-1"></i>Login
                </a>
            </li>
            <li class="nav-item ms-lg-2">
                <a class="btn btn-nav-action" href="register.html">
                    <i class="bi bi-person-plus-fill me-1"></i>Register
                </a>
            </li>
        `;
    }

    navPlaceholder.innerHTML = `
        <div class="top-notice-bar d-none d-md-block">
            <div class="container d-flex justify-content-between align-items-center">
                <div>
                    <span class="badge bg-gold text-dark me-2">Campus Portal</span>
                    <span>PBR Visvodaya Institute of Technology & Science (PBR VITS)</span>
                </div>
                <div>
                    <span class="me-3"><i class="bi bi-telephone-fill me-1 text-gold"></i>+91 8626 243930</span>
                    <span><i class="bi bi-envelope-fill me-1 text-gold"></i>events@pbrvits.edu.in</span>
                </div>
            </div>
        </div>
        <nav class="navbar navbar-expand-lg pbr-navbar">
            <div class="container">
                <a class="navbar-brand pbr-brand" href="index.html">
                    <div class="brand-badge">PBR VITS</div>
                    <div>
                        <div style="line-height: 1.1;">Event Management</div>
                        <span class="brand-sub">College Portal</span>
                    </div>
                </a>
                <button class="navbar-toggler border-0 text-white" type="button" data-bs-toggle="collapse" data-bs-target="#pbrNavContent" aria-controls="pbrNavContent" aria-expanded="false" aria-label="Toggle navigation">
                    <i class="bi bi-list fs-2 text-white"></i>
                </button>
                <div class="collapse navbar-collapse" id="pbrNavContent">
                    <ul class="navbar-nav ms-auto mb-2 mb-lg-0 align-items-lg-center">
                        <li class="nav-item">
                            <a class="nav-link pbr-nav-link ${isCurrent("index.html") || currentPath.endsWith("/") ? "active" : ""}" href="index.html">Home</a>
                        </li>
                        <li class="nav-item">
                            <a class="nav-link pbr-nav-link ${isCurrent("events.html") || isCurrent("event-details.html") ? "active" : ""}" href="events.html">Events</a>
                        </li>
                        <li class="nav-item">
                            <a class="nav-link pbr-nav-link ${isCurrent("announcements.html") ? "active" : ""}" href="announcements.html">Announcements</a>
                        </li>
                        <li class="nav-item">
                            <a class="nav-link pbr-nav-link ${isCurrent("about.html") ? "active" : ""}" href="about.html">About</a>
                        </li>
                        <li class="nav-item">
                            <a class="nav-link pbr-nav-link ${isCurrent("contact.html") ? "active" : ""}" href="contact.html">Contact</a>
                        </li>
                        ${authLinksHtml}
                    </ul>
                </div>
            </div>
        </nav>
    `;
}

function renderFooter() {
    const footerPlaceholder = document.getElementById("pbr-footer-placeholder");
    if (!footerPlaceholder) return;

    footerPlaceholder.innerHTML = `
        <footer class="pbr-footer">
            <div class="footer-top">
                <div class="container">
                    <div class="row g-4">
                        <div class="col-lg-4 col-md-6">
                            <div class="d-flex align-items-center gap-2 mb-3">
                                <span class="brand-badge fs-6">PBR VITS</span>
                                <h5 class="text-white mb-0">College Event Management</h5>
                            </div>
                            <p class="text-white-50 small mb-3">
                                PBR Visvodaya Institute of Technology & Science (PBR VITS) is dedicated to fostering academic excellence, technical innovation, cultural vibrancy, and athletic spirit through student-centric campus events.
                            </p>
                            <div class="d-flex gap-2">
                                <a href="events.html" class="btn btn-sm btn-outline-light rounded-pill px-3">Explore Events</a>
                                <a href="announcements.html" class="btn btn-sm btn-gold rounded-pill px-3">Campus Notices</a>
                            </div>
                        </div>
                        <div class="col-lg-2 col-md-6 col-6">
                            <h6 class="text-white fw-bold text-uppercase mb-3" style="letter-spacing: 0.05em;">Quick Links</h6>
                            <ul class="list-unstyled small d-flex flex-direction-column flex-column gap-2 mb-0">
                                <li><a href="index.html" class="text-white-50">Home</a></li>
                                <li><a href="events.html" class="text-white-50">All Events</a></li>
                                <li><a href="announcements.html" class="text-white-50">Announcements</a></li>
                                <li><a href="about.html" class="text-white-50">About PBR VITS</a></li>
                                <li><a href="contact.html" class="text-white-50">Contact Us</a></li>
                            </ul>
                        </div>
                        <div class="col-lg-3 col-md-6 col-6">
                            <h6 class="text-white fw-bold text-uppercase mb-3" style="letter-spacing: 0.05em;">Portals</h6>
                            <ul class="list-unstyled small d-flex flex-direction-column flex-column gap-2 mb-0">
                                <li><a href="login.html" class="text-white-50">Student Login</a></li>
                                <li><a href="register.html" class="text-white-50">New Student Registration</a></li>
                                <li><a href="login.html?role=admin" class="text-white-50">Admin Management Portal</a></li>
                                <li><a href="student-dashboard.html" class="text-white-50">Student Dashboard</a></li>
                                <li><a href="admin-dashboard.html" class="text-white-50">Administrator Dashboard</a></li>
                            </ul>
                        </div>
                        <div class="col-lg-3 col-md-6">
                            <h6 class="text-white fw-bold text-uppercase mb-3" style="letter-spacing: 0.05em;">Campus Info</h6>
                            <p class="text-white-50 small mb-2">
                                <i class="bi bi-geo-alt-fill text-gold me-2"></i>PBR VITS Campus, Udayagiri Road, Kavali, SPSR Nellore, Andhra Pradesh - 524201
                            </p>
                            <p class="text-white-50 small mb-2">
                                <i class="bi bi-telephone-fill text-gold me-2"></i>+91 8626 243930
                            </p>
                            <p class="text-white-50 small mb-0">
                                <i class="bi bi-envelope-fill text-gold me-2"></i>info@pbrvits.edu.in
                            </p>
                        </div>
                    </div>
                </div>
            </div>
            <div class="footer-bottom text-center">
                <div class="container">
                    <p class="mb-0">
                        &copy; 2026 <strong>PBR VITS</strong> – College Event Management System. Built for academic excellence & student community.
                    </p>
                </div>
            </div>
        </footer>
    `;
}
