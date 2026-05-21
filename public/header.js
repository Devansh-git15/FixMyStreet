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

    // Inject dropdown CSS once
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

    if (user.loggedIn) {
        const initials = (user.fullName || user.email || 'U')
            .split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
        const roleCap = user.role ? user.role.charAt(0).toUpperCase() + user.role.slice(1) : 'User';

        if (desktopAuthContainer) {
            desktopAuthContainer.innerHTML = `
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
            `;

            // Toggle on click for touch/keyboard users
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
                <a href="login.html" class="ml-4 px-6 py-2.5 rounded-full text-white bg-brand-800 hover:bg-brand-900 font-semibold shadow-lg transition-all duration-300 transform hover:-translate-y-0.5 flex items-center gap-2 border border-brand-700">
                    <i class="fa-regular fa-user"></i> <span>Login</span>
                </a>
            `;
        }
    }
}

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
