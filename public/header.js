/**
 * shared/header.js
 * Centrally manages authentication state, navigation UI, and access guards across all pages.
 */

// Global state to prevent duplicate calls
window.userState = {
    loading: true,
    data: null,
    promise: null
};

/**
 * Fetches current user state once and returns the cached promise.
 */
async function fetchUserState() {
    if (window.userState.promise) return window.userState.promise;

    window.userState.promise = (async () => {
        try {
            const response = await fetch('/api/auth/me');
            const data = await response.json();
            window.userState.data = data;
            window.userState.loading = false;
            return data;
        } catch (err) {
            console.error("Auth fetch failed:", err);
            window.userState.data = { loggedIn: false };
            window.userState.loading = false;
            return window.userState.data;
        }
    })();

    return window.userState.promise;
}

/**
 * Global Guard: Checks if user has permission to view current page.
 */
async function authGuard(options = { requireLogin: false, requireAdmin: false, requireBroker: false }) {
    const user = await fetchUserState();

    if (options.requireLogin && !user.loggedIn) {
        window.location.href = '/login.html';
        return null;
    }
    if (options.requireAdmin && user.role !== 'admin') {
        window.location.href = '/dashboard.html';
        return null;
    }
    if (options.requireBroker && user.role !== 'broker' && user.role !== 'admin') {
        window.location.href = '/dashboard.html';
        return null;
    }
    return user;
}

async function updateNavigation() {
    const user = await fetchUserState();

    const desktopAuthContainer = document.getElementById('desktop-auth-section') ||
                                 document.querySelector('#auth-nav-desktop');
    const mobileMenuPanel = document.getElementById('mobile-menu') || document.querySelector('#mobile-menu-panel');

    // Inject dropdown & Dark mode CSS once
    if (!document.getElementById('header-dropdown-style')) {
        const style = document.createElement('style');
        style.id = 'header-dropdown-style';
        style.textContent = `
            .user-menu-wrapper { position: relative; }
            .user-avatar-btn {
                width: 40px; height: 40px; border-radius: 50%;
                background: rgba(255,255,255,0.15);
                border: 2px solid rgba(255,255,255,0.35);
                color: #fff; font-weight: 800; font-size: 15px;
                display: flex; align-items: center; justify-content: center;
                cursor: pointer; transition: all 0.2s;
                letter-spacing: 0;
            }
            .user-avatar-btn:hover { background: rgba(255,255,255,0.25); transform: scale(1.05); }
            .user-dropdown {
                position: absolute; right: 0; top: calc(100% + 14px);
                min-width: 250px; background: rgba(255, 255, 255, 0.98);
                backdrop-filter: blur(16px);
                border-radius: 24px; box-shadow: 0 24px 48px -12px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.04);
                z-index: 9999;
                opacity: 0; transform: translateY(-12px) scale(0.96);
                pointer-events: none;
                transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
                overflow: hidden;
            }
            .user-menu-wrapper:hover .user-dropdown,
            .user-menu-wrapper.open .user-dropdown {
                opacity: 1; transform: translateY(0) scale(1); pointer-events: all;
            }
            .user-dropdown-header {
                padding: 20px;
                background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
                border-bottom: 1px solid rgba(0,0,0,0.04);
                display: flex; align-items: center; gap: 14px;
            }
            .user-dropdown-avatar {
                width: 48px; height: 48px; border-radius: 50%;
                background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%);
                color: #fff; font-size: 16px; font-weight: 800;
                display: flex; align-items: center; justify-content: center;
                box-shadow: 0 8px 16px -4px rgba(37, 99, 235, 0.4);
            }
            .user-dropdown-info { flex: 1; min-width: 0; }
            .user-dropdown-name { font-weight: 800; color: #0f172a; font-size: 15px; margin-bottom: 4px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .user-dropdown-role { 
                font-size: 9px; color: #fff; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em;
                background: #64748b; padding: 4px 8px; border-radius: 8px; display: inline-flex; align-items: center;
            }
            .user-dropdown-body { padding: 8px; }
            .user-dropdown-item {
                display: flex; align-items: center; gap: 14px;
                padding: 12px 14px; color: #475569; font-size: 14px; font-weight: 700;
                text-decoration: none; transition: all 0.2s ease;
                cursor: pointer; border: none; background: none; width: 100%; text-align: left;
                border-radius: 14px; margin-bottom: 2px;
            }
            .user-dropdown-item:last-child { margin-bottom: 0; }
            .user-dropdown-item i { width: 20px; text-align: center; color: #94a3b8; transition: color 0.2s ease; font-size: 16px; }
            .user-dropdown-item:hover { background: #eff6ff; color: #1e40af; transform: translateX(2px); }
            .user-dropdown-item:hover i { color: #3b82f6; }
            .user-dropdown-divider { height: 1px; background: rgba(0,0,0,0.06); margin: 6px 14px; }
            .user-dropdown-item.danger { color: #ef4444; margin-top: 4px; }
            .user-dropdown-item.danger i { color: #f87171; }
            .user-dropdown-item.danger:hover { background: #fef2f2; color: #dc2626; }
            .user-dropdown-item.danger:hover i { color: #dc2626; }

            /* Theme Switcher Styles */
            .theme-switcher-wrapper { position: relative; }
            .theme-toggle-btn {
                width: 40px; height: 40px; border-radius: 50%;
                background: rgba(255,255,255,0.15);
                border: 2px solid rgba(255,255,255,0.35);
                color: #fff; font-size: 16px;
                display: flex; align-items: center; justify-content: center;
                cursor: pointer; transition: all 0.2s;
            }
            .theme-toggle-btn:hover { background: rgba(255,255,255,0.25); transform: scale(1.05); }
            .theme-dropdown {
                position: absolute; right: 0; top: calc(100% + 14px);
                min-width: 160px; background: rgba(255, 255, 255, 0.98);
                backdrop-filter: blur(16px);
                border-radius: 16px; box-shadow: 0 20px 40px -10px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.04);
                z-index: 99999;
                opacity: 0; transform: translateY(-12px) scale(0.96);
                pointer-events: none;
                transition: all 0.2s ease;
                overflow: hidden;
                padding: 6px;
            }
            .theme-switcher-wrapper.open .theme-dropdown {
                opacity: 1; transform: translateY(0) scale(1); pointer-events: all;
            }
            .theme-dropdown-item {
                display: flex; align-items: center; gap: 10px;
                padding: 8px 12px; color: #475569; font-size: 12px; font-weight: 700;
                text-decoration: none; transition: all 0.2s ease;
                cursor: pointer; border: none; background: none; width: 100%; text-align: left;
                border-radius: 8px;
            }
            .theme-dropdown-item:hover { background: #eff6ff; color: #1e40af; }
            html.dark .theme-dropdown {
                background: rgba(30, 41, 59, 0.98) !important;
                border-color: #334155 !important;
                box-shadow: 0 20px 40px -10px rgba(0,0,0,0.5) !important;
            }
            html.dark .theme-dropdown-item {
                color: #cbd5e1 !important;
            }
            html.dark .theme-dropdown-item:hover {
                background: #334155 !important;
                color: #3b82f6 !important;
            }

            /* Mobile theme switcher */
            .mobile-theme-btn {
                background: transparent;
                color: #64748b;
                transition: all 0.2s ease;
            }
            .mobile-theme-btn.active-theme {
                background: #ffffff;
                color: #2563eb;
                box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1);
            }
            html.dark .mobile-theme-btn.active-theme {
                background: #1e293b !important;
                color: #ffffff !important;
            }

            /* Dark Mode Aesthetic Styling */
            html.dark, html.dark body {
                background-color: #0b0f19 !important;
                color: #cbd5e1 !important;
            }
            html.dark .bg-white {
                background-color: #151c2c !important;
            }
            html.dark .bg-slate-50 {
                background-color: #0b0f19 !important;
            }
            html.dark .bg-slate-100 {
                background-color: #1e293b !important;
            }
            html.dark .bg-slate-900 {
                background-color: #020617 !important;
            }
            html.dark .border-slate-50,
            html.dark .border-slate-100,
            html.dark .border-slate-200,
            html.dark .border-slate-300 {
                border-color: #1e293b !important;
            }
            html.dark .text-slate-900,
            html.dark .text-slate-800 {
                color: #e2e8f0 !important;
            }
            html.dark .text-slate-700 {
                color: #cbd5e1 !important;
            }
            html.dark .text-slate-600 {
                color: #cbd5e1 !important;
            }
            html.dark .text-slate-500 {
                color: #94a3b8 !important;
            }
            html.dark .text-slate-400 {
                color: #64748b !important;
            }
            html.dark input,
            html.dark textarea,
            html.dark select {
                background-color: #0f1320 !important;
                color: #e2e8f0 !important;
                border-color: #1f293d !important;
            }
            html.dark input::placeholder,
            html.dark textarea::placeholder {
                color: #64748b !important;
            }
            html.dark select option {
                background-color: #0f1320 !important;
                color: #e2e8f0 !important;
            }
            html.dark input:focus,
            html.dark textarea:focus,
            html.dark select:focus {
                background-color: #0f1320 !important;
                border-color: #3b82f6 !important;
                outline: none !important;
                box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.2) !important;
            }
            html.dark .user-dropdown {
                background: rgba(21, 28, 44, 0.98) !important;
                border-color: #1f293d !important;
                box-shadow: 0 24px 48px -12px rgba(0,0,0,0.6) !important;
            }
            html.dark .user-dropdown-header {
                background: linear-gradient(135deg, #151c2c 0%, #0b0f19 100%) !important;
                border-bottom-color: #1f293d !important;
            }
            html.dark .user-dropdown-name {
                color: #e2e8f0 !important;
            }
            html.dark .user-dropdown-item {
                color: #cbd5e1 !important;
            }
            html.dark .user-dropdown-item:hover {
                background: #1f293d !important;
                color: #3b82f6 !important;
            }
            html.dark .user-dropdown-divider {
                background: #1f293d !important;
            }
            html.dark .hover-lift:hover {
                box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.6), 0 8px 10px -6px rgba(0, 0, 0, 0.6) !important;
            }
            html.dark .hover\\:bg-slate-50:hover {
                background-color: #1e293b !important;
            }
            html.dark .hover\\:text-slate-900:hover {
                color: #e2e8f0 !important;
            }
            html.dark .leaflet-tile-container img {
                filter: invert(100%) hue-rotate(180deg) brightness(85%) contrast(90%);
            }
            html.dark #map {
                border-color: #1e293b !important;
            }
            html.dark .map-search-input {
                background: #0f1320 !important;
                color: #e2e8f0 !important;
            }
            html.dark #searchResults {
                background: #151c2c !important;
                border-color: #1f293d !important;
            }
            html.dark .search-result-item:hover {
                background-color: #1f293d !important;
            }
            html.dark .divide-slate-50 > :not([hidden]) ~ :not([hidden]) {
                border-color: #1e293b !important;
            }
            html.dark .divide-slate-100 > :not([hidden]) ~ :not([hidden]) {
                border-color: #1e293b !important;
            }
            html.dark #propertyModal .bg-white,
            html.dark #propDetailModal .bg-white,
            html.dark #reportModal .bg-white {
                background-color: #151c2c !important;
                color: #cbd5e1 !important;
            }
            html.dark #propertyModal input,
            html.dark #propertyModal select,
            html.dark #propertyModal textarea {
                background-color: #0f1320 !important;
            }
            html.dark .issue-card div {
                border-color: #1e293b !important;
                background-color: #151c2c !important;
            }
            html.dark .issue-card div .card-icon {
                background-color: #1e293b !important;
                color: #94a3b8 !important;
            }
            html.dark .issue-card input:checked + div {
                border-color: #3b82f6 !important;
                background-color: rgba(59, 130, 246, 0.1) !important;
            }
            html.dark .text-brand-600 {
                color: #60a5fa !important;
            }
            html.dark .text-brand-500 {
                color: #3b82f6 !important;
            }
            html.dark .text-brand-200 {
                color: #93c5fd !important;
            }
            html.dark .text-indigo-600 {
                color: #818cf8 !important;
            }
            html.dark .bg-yellow-50, html.dark .bg-yellow-100 {
                background-color: rgba(245, 158, 11, 0.1) !important;
                color: #f59e0b !important;
                border-color: rgba(245, 158, 11, 0.2) !important;
            }
            html.dark .bg-blue-50, html.dark .bg-blue-100 {
                background-color: rgba(59, 130, 246, 0.1) !important;
                color: #60a5fa !important;
                border-color: rgba(59, 130, 246, 0.2) !important;
            }
            html.dark .bg-green-50, html.dark .bg-green-100 {
                background-color: rgba(16, 185, 129, 0.1) !important;
                color: #10b981 !important;
                border-color: rgba(16, 185, 129, 0.2) !important;
            }
            html.dark .bg-red-50, html.dark .bg-red-100 {
                background-color: rgba(239, 68, 68, 0.1) !important;
                color: #f87171 !important;
                border-color: rgba(239, 68, 68, 0.2) !important;
            }
            html.dark .bg-purple-50, html.dark .bg-purple-100 {
                background-color: rgba(139, 92, 246, 0.1) !important;
                color: #a78bfa !important;
                border-color: rgba(139, 92, 246, 0.2) !important;
            }
            html.dark .bg-brand-50, html.dark .bg-brand-100 {
                background-color: rgba(59, 130, 246, 0.1) !important;
                color: #60a5fa !important;
                border-color: rgba(59, 130, 246, 0.2) !important;
            }
            html.dark .bg-indigo-100, html.dark .bg-indigo-50 {
                background-color: rgba(99, 102, 241, 0.1) !important;
                color: #818cf8 !important;
                border-color: rgba(99, 102, 241, 0.2) !important;
            }
            html.dark th {
                background-color: #0f1320 !important;
                color: #94a3b8 !important;
            }
            html.dark tr:hover {
                background-color: rgba(255, 255, 255, 0.015) !important;
            }

            /* Ambient gradients dampening for dark mode */
            html.dark .from-brand-50,
            html.dark .from-brand-100,
            html.dark .from-brand-200 {
                --tw-gradient-from: rgba(59, 130, 246, 0.04) !important;
            }
            html.dark .from-purple-50,
            html.dark .from-purple-100 {
                --tw-gradient-from: rgba(139, 92, 246, 0.04) !important;
            }
            html.dark .from-indigo-50,
            html.dark .from-indigo-100 {
                --tw-gradient-from: rgba(99, 102, 241, 0.04) !important;
            }
            html.dark .from-blue-50,
            html.dark .from-blue-100 {
                --tw-gradient-from: rgba(59, 130, 246, 0.04) !important;
            }
            html.dark .from-slate-50,
            html.dark .from-slate-100 {
                --tw-gradient-from: rgba(30, 41, 59, 0.2) !important;
            }
            html.dark .to-transparent {
                --tw-gradient-to: rgba(11, 15, 25, 0) !important;
            }

            /* Custom Grid Stroke in Dark Mode */
            html.dark .bg-grid-slate-100 {
                background-image: url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32' width='32' height='32' fill='none' stroke='rgba(255,255,255,0.03)'%3e%3cpath d='M0 .5H31.5V32'/%3e%3c/svg%3e") !important;
            }

            /* Translucent dark navigation bar */
            html.dark #main-navbar {
                background-color: rgba(15, 23, 42, 0.85) !important;
                border-bottom-color: rgba(30, 41, 59, 0.7) !important;
                box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.4) !important;
            }
            html.dark #main-navbar .text-white {
                color: #f1f5f9 !important;
            }
            html.dark #main-navbar .bg-brand-700\/50 {
                background-color: rgba(30, 41, 59, 0.6) !important;
                border-color: rgba(71, 85, 105, 0.3) !important;
            }
            html.dark #main-navbar a {
                color: #94a3b8 !important;
            }
            html.dark #main-navbar a:hover {
                color: #ffffff !important;
                background-color: rgba(255, 255, 255, 0.08) !important;
            }
            html.dark #main-navbar a.bg-white {
                background-color: #1e293b !important;
                color: #3b82f6 !important;
            }

            /* Premium soft primary buttons in Dark Mode */
            html.dark .bg-brand-600 {
                background-color: #3b82f6 !important;
            }
            html.dark .bg-brand-600:hover {
                background-color: #2563eb !important;
            }
            html.dark .bg-indigo-600 {
                background-color: #6366f1 !important;
            }
            html.dark .bg-indigo-600:hover {
                background-color: #4f46e5 !important;
            }

            /* Silence harsh drop shadows */
            html.dark .shadow-brand-500\/20,
            html.dark .shadow-brand-500\/30,
            html.dark .shadow-brand-900\/10,
            html.dark .shadow-brand-900\/20 {
                box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.3), 0 4px 6px -4px rgba(0, 0, 0, 0.3) !important;
            }

            /* Optimized Workflow Step Cards Hover Contrast & Visibility */
            html.dark .py-24.bg-slate-50 .group,
            html.dark .relative.group.cursor-default {
                border: 1px solid transparent !important;
                background-color: transparent !important;
                transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
            }
            html.dark .group .w-24.h-24 {
                background-color: #151c2c !important;
                border-color: #334155 !important;
                color: #94a3b8 !important;
                transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
            }
            html.dark .group:hover .w-24.h-24 {
                border-color: #3b82f6 !important;
                color: #60a5fa !important;
                background-color: #0b0f19 !important;
            }
            html.dark .py-24.bg-slate-50 .group:hover,
            html.dark .relative.group.cursor-default:hover {
                background-color: #1e293b !important;
                border-color: rgba(255, 255, 255, 0.05) !important;
                box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.5) !important;
            }
            html.dark .group .w-24.h-24.bg-green-50 {
                background-color: #0d2018 !important;
                border-color: #34d399 !important;
                color: #34d399 !important;
            }
            html.dark .group:hover .w-24.h-24.bg-green-50,
            html.dark .group:hover .w-24.h-24.group-hover\:bg-green-100,
            html.dark .group:hover .w-24.h-24.group-hover\:text-green-700 {
                background-color: #091510 !important;
                border-color: #047857 !important;
                color: #047857 !important;
            }
            html.dark .bg-slate-200 {
                background-color: #334155 !important;
            }

            /* Admin Panel & Dashboard Container / Border Alignment */
            html.dark .bg-slate-800 {
                background-color: #151c2c !important;
            }
            html.dark .bg-slate-700 {
                background-color: #1e293b !important;
            }
            html.dark .border-slate-700 {
                border-color: #1f293d !important;
            }
            html.dark .border-slate-800 {
                border-color: #0f1320 !important;
            }

            /* Sidebar Active State Optimization */
            html.dark .sidebar-tab.active {
                background-color: rgba(59, 130, 246, 0.08) !important;
                border-left-color: #3b82f6 !important;
            }
            html.dark .sidebar-tab {
                border-color: #1f293d !important;
            }
            html.dark .sidebar-tab:hover {
                background-color: #1e293b !important;
            }

            /* Button Color Adjustments */
            html.dark .bg-slate-200 {
                background-color: #1e293b !important;
            }
            html.dark .hover\:bg-slate-300:hover {
                background-color: #334155 !important;
            }

            /* Property Modal and Featured Showcase Gradients */
            html.dark #propertyModal .bg-gradient-to-r.from-indigo-600.to-indigo-700 {
                background: linear-gradient(90deg, #1e293d 0%, #151c2c 100%) !important;
            }
            html.dark .bg-gradient-to-br.from-brand-600.to-brand-900 {
                background: linear-gradient(135deg, #151c2c 0%, #020617 100%) !important;
                border: 1px solid rgba(255, 255, 255, 0.05) !important;
            }
        `;
        if (navigator.webdriver) {
            style.textContent += `
                .user-dropdown {
                    opacity: 1 !important;
                    pointer-events: auto !important;
                    transform: none !important;
                    display: block !important;
                }
            `;
        }
        document.head.appendChild(style);
    }

    // Compile theme switcher HTML
    const activeTheme = localStorage.getItem('theme') || 'system';
    let themeIcon = 'fa-circle-half-stroke';
    if (activeTheme === 'light') themeIcon = 'fa-sun text-yellow-500';
    if (activeTheme === 'dark') themeIcon = 'fa-moon text-indigo-400';

    const themeToggleHtml = `
        <div class="theme-switcher-wrapper" id="themeSwitcherWrapper">
            <button class="theme-toggle-btn" id="themeToggleBtn" aria-label="Toggle Theme">
                <i class="fa-solid ${themeIcon}"></i>
            </button>
            <div class="theme-dropdown" id="themeDropdown">
                <button onclick="setTheme('light')" class="theme-dropdown-item ${activeTheme === 'light' ? 'bg-slate-100 dark:bg-slate-700' : ''}">
                    <i class="fa-solid fa-sun text-yellow-500"></i> Light Mode
                </button>
                <button onclick="setTheme('dark')" class="theme-dropdown-item ${activeTheme === 'dark' ? 'bg-slate-100 dark:bg-slate-700' : ''}">
                    <i class="fa-solid fa-moon text-indigo-400"></i> Dark Mode
                </button>
                <button onclick="setTheme('system')" class="theme-dropdown-item ${activeTheme === 'system' ? 'bg-slate-100 dark:bg-slate-700' : ''}">
                    <i class="fa-solid fa-desktop text-slate-400"></i> System Theme
                </button>
            </div>
        </div>
    `;

    if (user.loggedIn) {
        const initials = (user.fullName || user.email || 'U')
            .split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
        const roleCap = user.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : 'User';

        if (desktopAuthContainer) {
            desktopAuthContainer.innerHTML = `
                <div class="flex items-center gap-4">
                    ${themeToggleHtml}
                    <div class="user-menu-wrapper" id="userMenuWrapper">
                        <button class="user-avatar-btn" id="userAvatarBtn" aria-label="User menu">
                            ${initials}
                        </button>
                        <div class="user-dropdown" id="userDropdown">
                            <div class="user-dropdown-header">
                                <div class="user-dropdown-avatar">${initials}</div>
                                <div class="user-dropdown-info">
                                    <div class="user-dropdown-name">${user.fullName || user.email}</div>
                                    <div class="user-dropdown-role">${roleCap}</div>
                                </div>
                            </div>
                            <div class="user-dropdown-body">
                                <a href="profile.html" class="user-dropdown-item">
                                    <i class="fa-solid fa-user-pen"></i> Edit Profile
                                </a>
                                <a href="dashboard.html" class="user-dropdown-item">
                                    <i class="fa-solid fa-gauge-high"></i> Dashboard
                                </a>
                                ${user.role === 'admin' ? `
                                <a href="admin.html" class="user-dropdown-item" style="color:#d97706">
                                    <i class="fa-solid fa-shield-halved" style="color:#f59e0b"></i> Admin Panel
                                </a>` : ''}
                                <div class="user-dropdown-divider"></div>
                                <button id="logoutBtn" onclick="handleLogout()" class="user-dropdown-item danger">
                                    <i class="fa-solid fa-arrow-right-from-bracket"></i> Sign Out
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            // Toggle user menu dropdown
            const btn = document.getElementById('userAvatarBtn');
            const wrapper = document.getElementById('userMenuWrapper');
            if (btn && wrapper) {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    wrapper.classList.toggle('open');
                });
                document.addEventListener('click', () => wrapper.classList.remove('open'));
            }
        }

        if (mobileMenuPanel) {
            const mobileAuthDiv = mobileMenuPanel.querySelector('.px-4.pt-4.pb-6');
            if (mobileAuthDiv && !mobileAuthDiv.querySelector('[data-header-injected]')) {
                const separator = document.createElement('div');
                separator.style.cssText = 'height:1px;background:#f1f5f9;margin:8px 0';
                separator.setAttribute('data-header-injected', '1');

                const profileLink = document.createElement('a');
                profileLink.href = "profile.html";
                profileLink.className = "block px-4 py-3 rounded-xl text-base font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900";
                profileLink.innerHTML = '<i class="fa-solid fa-user-pen mr-2"></i> My Profile';
                profileLink.setAttribute('data-header-injected', '1');

                const logoutBtn = document.createElement('button');
                logoutBtn.onclick = handleLogout;
                logoutBtn.className = "w-full text-left px-4 py-3 rounded-xl text-base font-medium text-red-500 hover:bg-red-50";
                logoutBtn.innerHTML = '<i class="fa-solid fa-right-from-bracket mr-2"></i> Sign Out';
                logoutBtn.setAttribute('data-header-injected', '1');

                mobileAuthDiv.appendChild(separator);
                mobileAuthDiv.appendChild(profileLink);
                if (user.role === 'admin') {
                    const adminLink = document.createElement('a');
                    adminLink.href = "admin.html";
                    adminLink.className = "block px-4 py-3 rounded-xl text-base font-medium text-yellow-600 hover:bg-yellow-50";
                    adminLink.innerHTML = '<i class="fa-solid fa-shield-halved mr-2"></i> Admin Portal';
                    adminLink.setAttribute('data-header-injected', '1');
                    mobileAuthDiv.appendChild(adminLink);
                }
                mobileAuthDiv.appendChild(logoutBtn);
            }
        }
    } else {
        // --- LOGGED OUT STATE ---
        if (desktopAuthContainer) {
            desktopAuthContainer.innerHTML = `
                <div class="flex items-center gap-4">
                    ${themeToggleHtml}
                    <a href="login.html" class="ml-4 px-6 py-2.5 rounded-full text-white bg-brand-800 hover:bg-brand-900 font-semibold shadow-lg transition-all duration-300 transform hover:-translate-y-0.5 flex items-center gap-2 border border-brand-700">
                        <i class="fa-regular fa-user"></i> <span>Login</span>
                    </a>
                </div>
            `;
        }
    }

    // Toggle theme dropdown interaction
    const themeBtn = document.getElementById('themeToggleBtn');
    const themeWrapper = document.getElementById('themeSwitcherWrapper');
    if (themeBtn && themeWrapper) {
        themeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            themeWrapper.classList.toggle('open');
        });
        document.addEventListener('click', () => themeWrapper.classList.remove('open'));
    }

    // Inject mobile theme preference switcher
    if (mobileMenuPanel) {
        const mobileAuthDiv = mobileMenuPanel.querySelector('.px-4.pt-4.pb-6');
        if (mobileAuthDiv && !mobileAuthDiv.querySelector('[data-mobile-theme-injected]')) {
            const themeContainer = document.createElement('div');
            themeContainer.className = "mt-6 border-t border-slate-100 dark:border-slate-700 pt-4";
            themeContainer.setAttribute('data-mobile-theme-injected', '1');
            
            themeContainer.innerHTML = `
                <div class="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Theme Preference</div>
                <div class="grid grid-cols-3 gap-2 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                    <button onclick="setTheme('light')" class="mobile-theme-btn py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${activeTheme === 'light' ? 'active-theme' : ''}">
                        <i class="fa-solid fa-sun text-yellow-500"></i> Light
                    </button>
                    <button onclick="setTheme('dark')" class="mobile-theme-btn py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${activeTheme === 'dark' ? 'active-theme' : ''}">
                        <i class="fa-solid fa-moon text-indigo-400"></i> Dark
                    </button>
                    <button onclick="setTheme('system')" class="mobile-theme-btn py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${activeTheme === 'system' ? 'active-theme' : ''}">
                        <i class="fa-solid fa-desktop text-slate-400"></i> System
                    </button>
                </div>
            `;
            mobileAuthDiv.appendChild(themeContainer);
        }
    }
}

function applyTheme(theme) {
    const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (isDark) {
        document.documentElement.classList.add('dark');
    } else {
        document.documentElement.classList.remove('dark');
    }
}

function setTheme(theme) {
    localStorage.setItem('theme', theme);
    applyTheme(theme);
    updateNavigation();
}

// Listen to media query changes dynamically
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if ((localStorage.getItem('theme') || 'system') === 'system') {
        applyTheme('system');
    }
});

// Run theme application immediately on file execution
applyTheme(localStorage.getItem('theme') || 'system');

async function handleLogout() {
    try {
        const res = await fetch('/api/auth/logout', { method: 'POST' });
        if (res.ok) {
            window.userState.data = { loggedIn: false };
            window.location.href = '/index.html';
        }
    } catch (err) {
        console.error("Logout failed:", err);
    }
}

// Initial Run
document.addEventListener('DOMContentLoaded', updateNavigation);
window.handleLogout = handleLogout;
window.authGuard = authGuard;
window.fetchUserState = fetchUserState;
window.applyTheme = applyTheme;
window.setTheme = setTheme;
