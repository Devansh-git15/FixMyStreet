// tests/02-reports.spec.js
const { test, expect } = require('@playwright/test');
const { loginAsAdmin } = require('./helpers/auth');

test.describe('Reports API', () => {

  test.beforeEach(async ({ page }) => { await loginAsAdmin(page); });

  test('GET /api/reports returns reports + stats', async ({ page }) => {
    const body = await (await page.request.get('/api/reports')).json();
    expect(body).toHaveProperty('reports');
    expect(body).toHaveProperty('stats');
    expect(Array.isArray(body.reports)).toBe(true);
    expect(body.stats).toHaveProperty('total');
  });

  test('GET /api/reports/all is public (no auth)', async ({ request }) => {
    const res = await request.get('/api/reports/all');
    expect(res.status()).toBe(200);
    expect(Array.isArray(await res.json())).toBe(true);
  });

  test('unauthenticated GET /api/reports → 401', async ({ request }) => {
    expect((await request.get('/api/reports')).status()).toBe(401);
  });

  test('POST /api/reports creates report with complaintId', async ({ page }) => {
    const res  = await page.request.post('/api/reports', {
      data: { issueType: 'Roads', location: 'Test Lane', description: 'Pothole', priority: 'High' }
    });
    expect(res.status()).toBe(201);
    const body = await res.json();
    expect(body.complaintId).toMatch(/^#FIX-/);
    expect(body).toHaveProperty('id');
  });

  test('POST /api/reports without required fields → 400', async ({ page }) => {
    expect((await page.request.post('/api/reports', { data: { description: 'only desc' } })).status()).toBe(400);
  });

  test('GET /api/reports/:id returns correct report', async ({ page }) => {
    const { id } = await (await page.request.post('/api/reports', {
      data: { issueType: 'Water', location: 'Pipe Road', priority: 'Critical' }
    })).json();
    const report = await (await page.request.get(`/api/reports/${id}`)).json();
    expect(report.id).toBe(id);
    expect(report.issueType).toBe('Water');
  });

  test('GET /api/reports/9999999 → 404', async ({ page }) => {
    expect((await page.request.get('/api/reports/9999999')).status()).toBe(404);
  });

  test('PATCH status → In Progress', async ({ page }) => {
    const { id } = await (await page.request.post('/api/reports', {
      data: { issueType: 'Garbage', location: 'Dump St', priority: 'Medium' }
    })).json();
    const res = await page.request.patch(`/api/reports/${id}/status`, { data: { status: 'In Progress', note: 'On it' } });
    expect(res.status()).toBe(200);
    expect((await res.json()).newStatus).toBe('In Progress');
  });

  test('PATCH status → Resolved', async ({ page }) => {
    const { id } = await (await page.request.post('/api/reports', {
      data: { issueType: 'Street Light', location: 'Dark Ave', priority: 'Low' }
    })).json();
    const res = await page.request.patch(`/api/reports/${id}/status`, { data: { status: 'Resolved' } });
    expect(res.status()).toBe(200);
    expect((await res.json()).newStatus).toBe('Resolved');
  });

  test('PATCH with invalid status → 400', async ({ page }) => {
    const { id } = await (await page.request.post('/api/reports', { data: { issueType: 'Other', location: 'X' } })).json();
    expect((await page.request.patch(`/api/reports/${id}/status`, { data: { status: 'Vaporized' } })).status()).toBe(400);
  });

});

test.describe('Reports UI', () => {

  test.beforeEach(async ({ page }) => { await loginAsAdmin(page); });

  test('report.html loads complaint form', async ({ page }) => {
    await page.goto('/report.html');
    await expect(page.locator('#complaintForm')).toBeVisible();
    await expect(page.locator('#description')).toBeVisible();
    await expect(page.locator('#location')).toBeVisible();
  });

  test('submit without issue type shows validation error', async ({ page }) => {
    await page.goto('/report.html');
    await page.fill('#description', 'Test description');
    await page.locator('#location').evaluate(el => el.removeAttribute('readonly'));
    await page.fill('#location', 'Test Location');
    await page.click('#submitBtn');
    await expect(page.locator('#typeError')).toBeVisible();
  });

  test('submit valid report and redirect to dashboard', async ({ page }) => {
    await page.goto('/report.html');
    await page.locator('input[name="issueType"][value="Roads"]').check({ force: true });
    await page.fill('#description', 'Big pothole causing accidents');
    await page.locator('#location').evaluate(el => el.removeAttribute('readonly'));
    await page.fill('#location', 'Sector 17, Chandigarh');
    await page.locator('#latitude').evaluate(el => el.value = '30.7333');
    await page.locator('#longitude').evaluate(el => el.value = '76.7794');
    await page.selectOption('#priority', 'High');
    await page.click('#submitBtn');
    await page.waitForURL('**/dashboard.html', { timeout: 10000 });
    await expect(page).toHaveURL(/dashboard\.html/);
  });

});
