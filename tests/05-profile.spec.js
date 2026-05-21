// tests/05-profile.spec.js
const { test, expect } = require('@playwright/test');
const { ADMIN, loginAsAdmin } = require('./helpers/auth');

test.describe('User Profile API', () => {

  test.beforeEach(async ({ page }) => { await loginAsAdmin(page); });

  test('GET /api/users/me returns admin profile', async ({ page }) => {
    const user = await (await page.request.get('/api/users/me')).json();
    expect(user).toHaveProperty('id');
    expect(user.email).toBe(ADMIN.email);
  });

  test('unauthenticated GET /api/users/me → 401', async ({ request }) => {
    expect((await request.get('/api/users/me')).status()).toBe(401);
  });

  test('PATCH /api/users/me updates city', async ({ page }) => {
    expect((await page.request.patch('/api/users/me', { data: { city: 'Bangalore' } })).status()).toBe(200);
    expect((await (await page.request.get('/api/users/me')).json()).city).toBe('Bangalore');
    await page.request.patch('/api/users/me', { data: { city: 'Chandigarh' } }); // reset
  });

  test('PATCH /api/users/me updates phone', async ({ page }) => {
    expect((await page.request.patch('/api/users/me', { data: { phone: '9123456789' } })).status()).toBe(200);
  });

  test('GET /api/reports/:id/history returns status entries', async ({ page }) => {
    const { id } = await (await page.request.post('/api/reports', {
      data: { issueType: 'Park', location: 'History Park', priority: 'Low' }
    })).json();
    await page.request.patch(`/api/reports/${id}/status`, { data: { status: 'In Progress', note: 'On it' } });
    const history = await (await page.request.get(`/api/reports/${id}/history`)).json();
    expect(Array.isArray(history)).toBe(true);
    expect(history.length).toBeGreaterThan(0);
    expect(history[0]).toHaveProperty('newStatus');
    expect(history[0]).toHaveProperty('changedByName');
  });

});

test.describe('Page Auth Guards', () => {

  test('profile.html is protected → redirects to login', async ({ page }) => {
    await page.goto('/profile.html');
    await page.waitForURL('**/login.html', { timeout: 10000 });
    expect(page.url()).toMatch(/login\.html/);
  });

  test('dashboard.html is protected → redirects to login', async ({ page }) => {
    // Explicitly logout to be certain
    await page.context().clearCookies();
    await page.goto('/dashboard.html');
    await page.waitForURL('**/login.html', { timeout: 15000 });
    // Verify it settled on the login page with the form visible
    await expect(page.locator('#loginForm')).toBeVisible();
  });

  test('dashboard.html loads when logged in', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/dashboard.html');
    await expect(page.locator('#logoutBtn')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('#statTotal')).toBeVisible();
    await expect(page.locator('#reportsTableBody')).toBeVisible();
  });

  test('admin.html is protected → redirects to login', async ({ page }) => {
    await page.context().clearCookies();
    await page.goto('/admin.html');
    await page.waitForURL('**/login.html', { timeout: 10000 });
    expect(page.url()).toMatch(/login\.html/);
  });

});
