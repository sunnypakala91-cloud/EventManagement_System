/**
 * PBR VITS College Event Management System - API Client & Global Helpers
 */

const API_BASE = "/api";

const API = {
    getToken() {
        return localStorage.getItem("pbr_token");
    },

    getUser() {
        try {
            const userStr = localStorage.getItem("pbr_user");
            return userStr ? JSON.parse(userStr) : null;
        } catch (e) {
            return null;
        }
    },

    setSession(token, user) {
        localStorage.setItem("pbr_token", token);
        localStorage.setItem("pbr_user", JSON.stringify(user));
    },

    clearSession() {
        localStorage.removeItem("pbr_token");
        localStorage.removeItem("pbr_user");
    },

    isLoggedIn() {
        return !!this.getToken() && !!this.getUser();
    },

    isAdmin() {
        const user = this.getUser();
        return user && user.role === "admin";
    },

    isStudent() {
        const user = this.getUser();
        return user && user.role === "student";
    },

    async request(endpoint, options = {}) {
        const headers = {
            "Content-Type": "application/json",
            ...(options.headers || {})
        };

        const token = this.getToken();
        if (token) {
            headers["Authorization"] = `Bearer ${token}`;
        }

        try {
            const response = await fetch(`${API_BASE}${endpoint}`, {
                ...options,
                headers
            });

            const data = await response.json();

            // Handle unauthorized / expired token
            if (response.status === 401 && !endpoint.includes("/login") && !endpoint.includes("/register")) {
                this.clearSession();
                API.showToast("Your session has expired. Please log in again.", "warning");
                setTimeout(() => {
                    window.location.href = "login.html";
                }, 1200);
                throw new Error(data.message || "Unauthorized");
            }

            if (!response.ok) {
                throw new Error(data.message || "Something went wrong.");
            }

            return data;
        } catch (err) {
            throw err;
        }
    },

    get(endpoint) {
        return this.request(endpoint, { method: "GET" });
    },

    post(endpoint, body) {
        return this.request(endpoint, {
            method: "POST",
            body: JSON.stringify(body)
        });
    },

    put(endpoint, body) {
        return this.request(endpoint, {
            method: "PUT",
            body: JSON.stringify(body)
        });
    },

    patch(endpoint, body) {
        return this.request(endpoint, {
            method: "PATCH",
            body: JSON.stringify(body)
        });
    },

    delete(endpoint) {
        return this.request(endpoint, { method: "DELETE" });
    },

    async getBlob(endpoint) {
        const headers = {};
        const token = this.getToken();
        if (token) {
            headers["Authorization"] = `Bearer ${token}`;
        }

        const response = await fetch(`${API_BASE}${endpoint}`, { headers });

        if (!response.ok) {
            let message = "Unable to download the file.";
            try {
                const data = await response.json();
                message = data.message || message;
            } catch (e) { /* non-JSON error body */ }

            if (response.status === 401) {
                this.clearSession();
                API.showToast("Your session has expired. Please log in again.", "warning");
                setTimeout(() => { window.location.href = "login.html"; }, 1200);
            }
            throw new Error(message);
        }

        return response.blob();
    },

    // UI Toast Notification
    showToast(message, type = "info") {
        let container = document.getElementById("toast-container");
        if (!container) {
            container = document.createElement("div");
            container.id = "toast-container";
            document.body.appendChild(container);
        }

        const icons = {
            success: "bi-check-circle-fill text-success",
            error: "bi-exclamation-triangle-fill text-danger",
            warning: "bi-exclamation-circle-fill text-warning",
            info: "bi-info-circle-fill text-info"
        };

        const toast = document.createElement("div");
        toast.className = `custom-toast toast-${type}`;
        toast.innerHTML = `
            <i class="bi ${icons[type] || icons.info} fs-5"></i>
            <div class="toast-content flex-grow-1">
                <div class="fw-bold text-dark text-capitalize">${type}</div>
                <div class="text-secondary small">${message}</div>
            </div>
            <button type="button" class="btn-close btn-close-sm" onclick="this.parentElement.remove()"></button>
        `;

        container.appendChild(toast);

        setTimeout(() => {
            if (toast.parentElement) {
                toast.style.opacity = "0";
                toast.style.transform = "translateX(100%)";
                toast.style.transition = "all 0.3s ease";
                setTimeout(() => toast.remove(), 300);
            }
        }, 4000);
    },

    formatDate(dateString) {
        if (!dateString) return "N/A";
        const date = new Date(dateString);
        return date.toLocaleDateString("en-IN", {
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    },

    formatTime(timeString) {
        if (!timeString) return "N/A";
        // format 09:30:00 to 9:30 AM
        const parts = timeString.split(":");
        let hours = parseInt(parts[0], 10);
        const minutes = parts[1];
        const ampm = hours >= 12 ? "PM" : "AM";
        hours = hours % 12 || 12;
        return `${hours}:${minutes} ${ampm}`;
    }
};

window.API = API;
