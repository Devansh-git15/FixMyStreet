// tests/04-comments.spec.js
const { test, expect } = require('@playwright/test');
const { loginAsAdmin } = require('./helpers/auth');

let sharedReportId;

test.describe('Comments', () => {

  test.beforeAll(async ({ browser }) => {
    const ctx  = await browser.newContext();
    const page = await ctx.newPage();
    await loginAsAdmin(page);
    const res = await page.request.post('/api/reports', {
      data: { issueType: 'Roads', location: 'Comment Lane', priority: 'Low' }
    });
    sharedReportId = (await res.json()).id;
    await ctx.close();
  });

  test.beforeEach(async ({ page }) => { await loginAsAdmin(page); });

  test('POST comment → 201 with commentId', async ({ page }) => {
    const res  = await page.request.post(`/api/reports/${sharedReportId}/comments`, {
      data: { comment: 'This road is terrible.' }
    });
    expect(res.status()).toBe(201);
    expect(await res.json()).toHaveProperty('commentId');
  });

  test('GET comments returns array with content + author', async ({ page }) => {
    await page.request.post(`/api/reports/${sharedReportId}/comments`, { data: { comment: 'Fetch check comment.' } });
    const comments = await (await page.request.get(`/api/reports/${sharedReportId}/comments`)).json();
    expect(Array.isArray(comments)).toBe(true);
    expect(comments.length).toBeGreaterThan(0);
    expect(comments[0]).toHaveProperty('comment');
    expect(comments[0]).toHaveProperty('fullName');
  });

  test('POST whitespace-only comment → 400', async ({ page }) => {
    expect((await page.request.post(`/api/reports/${sharedReportId}/comments`, { data: { comment: '   ' } })).status()).toBe(400);
  });

  test('unauthenticated POST comment → 401', async ({ request }) => {
    expect((await request.post(`/api/reports/${sharedReportId}/comments`, { data: { comment: 'Sneaky' } })).status()).toBe(401);
  });

  test('DELETE own comment → 200', async ({ page }) => {
    const { commentId } = await (await page.request.post(`/api/reports/${sharedReportId}/comments`, { data: { comment: 'To delete.' } })).json();
    const delRes = await page.request.delete(`/api/comments/${commentId}`);
    expect(delRes.status()).toBe(200);
    expect((await delRes.json()).message).toMatch(/deleted/i);
  });

  test('DELETE non-existent comment → 404', async ({ page }) => {
    expect((await page.request.delete('/api/comments/9999999')).status()).toBe(404);
  });

});
