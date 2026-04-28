// tests/01-auth.spec.js
const { test, expect } = require('@playwright/test');
const { ADMIN, loginAsAdmin } = require('./helpers/auth');

test.describe('Login Page UI', () => {

  test('login page renders all fields', async ({ page }) => {
    await page.goto('/login.html');
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.locator('#password')).toBeVisible();
    await expect(page.locator('#submitBtn')).toBeVisible();
  });

  test('homepage shows FixMyStreet brand', async ({ page }) => {
    await page.goto('/index.html');
    await expect(page).toHaveTitle(/FixMyStreet/i);
  });

  test('wrong password shows error message', async ({ page }) => {
    await page.goto('/login.html');
    await page.fill('#email', ADMIN.email);
    await page.fill('#password', 'wrongpassword');
    await page.click('#submitBtn');
    await expect(page.locator('#errorMessage')).toBeVisible();
    await expect(page.locator('#errorMessage')).toContainText(/invalid credentials/i);
  });

  test('non-existent email shows error', async ({ page }) => {
    await page.goto('/login.html');
    await page.fill('#email', 'nobody@nowhere.com');
    await page.fill('#password', 'anypassword');
    await page.click('#submitBtn');
    await expect(page.locator('#errorMessage')).toBeVisible();
  });

  test('admin login via UI redirects to admin.html', async ({ page }) => {
    await loginAsAdmin(page);
    await expect(page).toHaveURL(/admin\.html/);
  });

});

test.describe('Session API', () => {

  test('unauthenticated GET /api/auth/me → loggedIn: false', async ({ request }) => {
    const body = await (await request.get('/api/auth/me')).json();
    expect(body.loggedIn).toBe(false);
  });

  test('unauthenticated GET /api/reports → 401', async ({ request }) => {
    expect((await request.get('/api/reports')).status()).toBe(401);
  });

  test('after UI login, page.request sees admin session', async ({ page }) => {
    await loginAsAdmin(page);
    const body = await (await page.request.get('/api/auth/me')).json();
    expect(body.loggedIn).toBe(true);
    expect(body.role).toBe('admin');
  });

  test('after logout, session is cleared', async ({ page }) => {
    await loginAsAdmin(page);
    await page.request.post('/api/auth/logout');
    const body = await (await page.request.get('/api/auth/me')).json();
    expect(body.loggedIn).toBe(false);
  });

});

test.describe('Signup Page UI', () => {

  test('signup page renders role cards and form', async ({ page }) => {
    await page.goto('/signup.html');
    await expect(page.locator('#cardCitizen')).toBeVisible();
    await expect(page.locator('#cardBroker')).toBeVisible();
    await expect(page.locator('#signupForm')).toBeVisible();
  });

  test('mismatched passwords shows inline error', async ({ page }) => {
    await page.goto('/signup.html');
    await page.fill('#firstName', 'Test');
    await page.fill('#lastName', 'User');
    await page.fill('#email', 'mismatch@example.com');
    await page.fill('#phoneNumber', '9876543210');
    await page.fill('#password', 'abc123');
    await page.fill('#confirmPassword', 'doesnotmatch');
    await page.click('#submitBtn');
    await expect(page.locator('#errorText')).toContainText(/passwords do not match/i);
  });

  test('short password stays on signup (HTML5 native validation)', async ({ page }) => {
    await page.goto('/signup.html');
    await page.fill('#firstName', 'Test');
    await page.fill('#lastName', 'User');
    await page.fill('#email', 'shortpw@example.com');
    await page.fill('#phoneNumber', '9876543210');
    await page.fill('#password', '123');
    await page.fill('#confirmPassword', '123');
    await page.click('#submitBtn');
    await expect(page).toHaveURL(/signup\.html/);
  });

});

test.describe('Account Status Enforcement', () => {

  test('suspended user blocked at login (403)', async ({ page }) => {
    const email = `suspend_auth_${Date.now()}@test.com`;
    await loginAsAdmin(page);
    await page.request.post('/api/auth/signup', {
      data: { fullName: 'Suspend Tester', email, phone: '8000000001', password: 'test123', city: 'Delhi', role: 'citizen' }
    });
    const users  = await (await page.request.get('/api/admin/users')).json();
    const target = users.find(u => u.email === email);
    if (target) {
      await page.request.patch(`/api/admin/users/${target.id}/status`, { data: { status: 'suspended' } });
    }
    await page.request.post('/api/auth/logout');
    expect((await page.request.post('/api/auth/login', { data: { email, password: 'test123' } })).status()).toBe(403);
  });

  test('deactivated user blocked at login (403)', async ({ page }) => {
    const email = `deact_auth_${Date.now()}@test.com`;
    await loginAsAdmin(page);
    await page.request.post('/api/auth/signup', {
      data: { fullName: 'Deact Tester', email, phone: '8000000002', password: 'test123', city: 'Mumbai', role: 'citizen' }
    });
    const users  = await (await page.request.get('/api/admin/users')).json();
    const target = users.find(u => u.email === email);
    if (target) {
      await page.request.patch(`/api/admin/users/${target.id}/status`, { data: { status: 'deactivated' } });
    }
    await page.request.post('/api/auth/logout');
    expect((await page.request.post('/api/auth/login', { data: { email, password: 'test123' } })).status()).toBe(403);
  });

});
