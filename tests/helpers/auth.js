// tests/helpers/auth.js
const ADMIN = { email: 'admin@fixmystreet.com', password: 'admin123' };

/**
 * Login via browser UI — cookies are shared with page.request after this.
 * Waits for redirect to complete.
 */
async function loginAsAdmin(page) {
  await page.goto('/login.html');
  await page.fill('#email', ADMIN.email);
  await page.fill('#password', ADMIN.password);
  // Wait for the response and the redirect
  await Promise.all([
    page.waitForResponse(res => res.url().includes('/api/auth/login') && res.status() === 200),
    page.click('#submitBtn'),
  ]);
  // The redirect happens via window.location.href in JS, so we wait for the URL
  await page.waitForURL('**/admin.html', { timeout: 15000 });
}

/**
 * Logout via browser page request.
 */
async function logout(page) {
  await page.goto('/login.html'); // navigate first to ensure baseURL is set
  await page.request.post('/api/auth/logout');
}

module.exports = { ADMIN, loginAsAdmin, logout };
