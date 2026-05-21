// tests/03-admin.spec.js
const { test, expect } = require('@playwright/test');
const { ADMIN, loginAsAdmin } = require('./helpers/auth');

test.describe('Admin Panel API', () => {

  test.beforeEach(async ({ page }) => { await loginAsAdmin(page); });

  test('GET /api/admin/stats returns numeric totals', async ({ page }) => {
    const body = await (await page.request.get('/api/admin/stats')).json();
    expect(body).toHaveProperty('totalReports');
    expect(body).toHaveProperty('totalUsers');
    expect(body).toHaveProperty('pending');
    expect(body).toHaveProperty('resolved');
    expect(typeof body.totalReports).toBe('number');
  });

  test('GET /api/admin/users includes accountStatus', async ({ page }) => {
    const users     = await (await page.request.get('/api/admin/users')).json();
    const adminUser = users.find(u => u.email === ADMIN.email);
    expect(adminUser?.role).toBe('admin');
    expect(adminUser).toHaveProperty('accountStatus');
  });

  test('unauthenticated /api/admin/stats → 401/403', async ({ request }) => {
    expect([401, 403]).toContain((await request.get('/api/admin/stats')).status());
  });

  test('unauthenticated /api/admin/users → 401/403', async ({ request }) => {
    expect([401, 403]).toContain((await request.get('/api/admin/users')).status());
  });

  test('admin can suspend a user', async ({ page }) => {
    const email = `s_${Date.now()}@t.com`;
    await page.request.post('/api/auth/signup', {
      data: { fullName: 'S Test', email, phone: '9222000001', password: 'p123456', city: 'Mumbai', role: 'citizen' }
    });
    const target = (await (await page.request.get('/api/admin/users')).json()).find(u => u.email === email);
    expect(target).toBeTruthy();
    const res = await page.request.patch(`/api/admin/users/${target.id}/status`, { data: { status: 'suspended' } });
    expect(res.status()).toBe(200);
    const updated = (await (await page.request.get('/api/admin/users')).json()).find(u => u.email === email);
    expect(updated?.accountStatus).toBe('suspended');
  });

  test('admin can deactivate a user', async ({ page }) => {
    const email = `d_${Date.now()}@t.com`;
    await page.request.post('/api/auth/signup', {
      data: { fullName: 'D Test', email, phone: '9222000002', password: 'p123456', city: 'Delhi', role: 'citizen' }
    });
    const target = (await (await page.request.get('/api/admin/users')).json()).find(u => u.email === email);
    expect(target).toBeTruthy();
    await page.request.patch(`/api/admin/users/${target.id}/status`, { data: { status: 'deactivated' } });
    const updated = (await (await page.request.get('/api/admin/users')).json()).find(u => u.email === email);
    expect(updated?.accountStatus).toBe('deactivated');
  });

  test('admin can reactivate a suspended user', async ({ page }) => {
    const email = `r_${Date.now()}@t.com`;
    await page.request.post('/api/auth/signup', {
      data: { fullName: 'R Test', email, phone: '9222000003', password: 'p123456', city: 'Bangalore', role: 'citizen' }
    });
    const target = (await (await page.request.get('/api/admin/users')).json()).find(u => u.email === email);
    await page.request.patch(`/api/admin/users/${target.id}/status`, { data: { status: 'suspended' } });
    await page.request.patch(`/api/admin/users/${target.id}/status`, { data: { status: 'active' } });
    const updated = (await (await page.request.get('/api/admin/users')).json()).find(u => u.email === email);
    expect(updated?.accountStatus).toBe('active');
  });

  test('admin cannot suspend themselves → 400', async ({ page }) => {
    const adminUser = (await (await page.request.get('/api/admin/users')).json()).find(u => u.email === ADMIN.email);
    expect((await page.request.patch(`/api/admin/users/${adminUser.id}/status`, { data: { status: 'suspended' } })).status()).toBe(400);
  });

  test('invalid status → 400', async ({ page }) => {
    const nonAdmin = (await (await page.request.get('/api/admin/users')).json()).find(u => u.role !== 'admin');
    if (nonAdmin) {
      expect((await page.request.patch(`/api/admin/users/${nonAdmin.id}/status`, { data: { status: 'banned' } })).status()).toBe(400);
    }
  });

});

test.describe('Admin Panel UI', () => {

  test.beforeEach(async ({ page }) => { await loginAsAdmin(page); });

  test('admin.html loads Overview stats', async ({ page }) => {
    await page.goto('/admin.html');
    await expect(page.locator('#section-overview')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('#st-total')).toBeVisible();
    await expect(page.locator('#st-users')).toBeVisible();
  });

  test('Users section table loads', async ({ page }) => {
    await page.goto('/admin.html');
    // Wait for init() to finish loading the overview first
    await expect(page.locator('#section-overview')).toBeVisible({ timeout: 15000 });
    await page.click('button[data-section="users"]');
    await expect(page.locator('#section-users')).toBeVisible();
    await expect(page.locator('#usersTbody tr').first()).toBeVisible({ timeout: 15000 });
  });

  test('Reports section filter controls visible', async ({ page }) => {
    await page.goto('/admin.html');
    // Wait for init() to finish loading the overview first
    await expect(page.locator('#section-overview')).toBeVisible({ timeout: 15000 });
    await page.click('button[data-section="reports"]');
    await expect(page.locator('#section-reports')).toBeVisible();
    await expect(page.locator('#filterStatus')).toBeVisible();
    await expect(page.locator('#filterPriority')).toBeVisible();
    await expect(page.locator('#searchInput')).toBeVisible();
  });

  test('unauthenticated user redirected from admin.html', async ({ page }) => {
    await page.context().clearCookies();
    await page.goto('/admin.html');
    await page.waitForURL('**/login.html', { timeout: 15000 });
    expect(page.url()).toMatch(/login\.html/);
  });

});
