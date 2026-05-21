// tests/06-broker.spec.js
const { test, expect } = require('@playwright/test');
const db = require('../database');
const { pool, initPromise } = require('../database');

// Helper to get OTP from DB
async function getOTP(email) {
    return new Promise((resolve, reject) => {
        db.get("SELECT otp FROM otps WHERE email = ? ORDER BY id DESC LIMIT 1", [email], (err, row) => {
            if (err) reject(err);
            resolve(row ? row.otp : null);
        });
    });
}

test.describe('Broker Lifecycle and Edit Listing', () => {
    test.beforeAll(async () => {
        if (initPromise) {
            await initPromise;
        }
    });

    test.afterAll(async () => {
        if (initPromise) {
            try { await initPromise; } catch (e) {}
        }
        if (pool) {
            await pool.end();
        }
    });

    const timestamp = Date.now();
    const brokerEmail = `broker_${timestamp}@test.com`;
    const citizenEmail = `citizen_${timestamp}@test.com`;
    const password = 'Password123!';
    const propertyTitle = `Luxury Penthouse ${timestamp}`;
    const updatedTitle = `Extreme Luxury Penthouse ${timestamp}`;

    test('Broker Signup, OTP Verification, and Profile Consistency', async ({ page }) => {
        // 1. Signup
        await page.goto('/signup.html');
        await page.click('#cardBroker');
        await page.fill('#firstName', 'Rich');
        await page.fill('#lastName', 'Estate');
        await page.fill('#email', brokerEmail);
        await page.fill('#phoneNumber', '9876543210');
        await page.fill('#password', password);
        await page.fill('#confirmPassword', password);
        await page.selectOption('#city', 'Chandigarh');
        await page.click('#submitBtn');

        // 2. Wait for OTP page
        await expect(page.locator('h1')).toHaveText(/Email Verification/i);

        // 3. Fetch OTP from DB
        const otp = await getOTP(brokerEmail);
        expect(otp).not.toBeNull();

        // 4. Verify OTP
        await page.fill('#otpCode', otp);
        await page.click('#verifyBtn');

        // 5. Verify Dashboard redirect and role
        await page.waitForURL('**/dashboard.html');
        await expect(page.locator('#dashboardTitle')).toContainText(/Broker/i);
        await expect(page.locator('#roleBadge')).toBeVisible();
    });

    test('Broker can List and Edit a Property', async ({ page }) => {
        // Login as the broker created in previous test (or skip signup if we used a fixed email, 
        // but here we use a session from the same test run or just login again)
        await page.goto('/login.html');
        await page.fill('#email', brokerEmail);
        await page.fill('#password', password);
        await page.click('#submitBtn');
        await page.waitForURL('**/dashboard.html');

        // Switch to properties tab
        await page.click('#propertySidebarBtn');
        await expect(page.locator('#propertiesView')).toBeVisible();

        // 1. List Property
        await page.click('#inlineAddPropBtn');
        await page.fill('#propTitle', propertyTitle);
        await page.fill('#propPrice', '50000');
        await page.selectOption('#propBeds', '3');
        await page.fill('#propLocation', 'Sector 17, Chandigarh');
        await page.fill('#propDesc', 'Panoramic views and private elevator.');
        await page.click('#savePropBtn');

        // Verify it appeared
        await expect(page.locator('#propertiesGrid')).toContainText(propertyTitle);
        await expect(page.locator('#statPropTotal')).toHaveText('1');

        // 2. Edit Property (The implementation I just added)
        await page.click('.fa-pen-to-square'); // Click the edit icon
        await expect(page.locator('#propModalTitle')).toHaveText(/Edit Property/i);
        await expect(page.locator('#propTitle')).toHaveValue(propertyTitle);

        // Update title and price
        await page.fill('#propTitle', updatedTitle);
        await page.fill('#propPrice', '65000');
        await page.click('#savePropBtn');

        // Verify updates
        await expect(page.locator('#propertiesGrid')).toContainText(updatedTitle);
        await expect(page.locator('#propertiesGrid')).toContainText('65,000');
    });

    test('Broker can Toggle Status and Delete', async ({ page }) => {
        await page.goto('/login.html');
        await page.fill('#email', brokerEmail);
        await page.fill('#password', password);
        await page.click('#submitBtn');
        await page.click('#propertySidebarBtn');

        // 1. Mark Rented
        await page.click('text=Mark Rented');
        await expect(page.locator('text=rented').first()).toBeVisible();
        await expect(page.locator('#statPropOccupied')).toHaveText('1');
        await expect(page.locator('#statPropVacant')).toHaveText('0');

        // 2. Delete
        page.on('dialog', dialog => dialog.accept()); // Handle confirmation alert
        await page.click('.fa-trash-can');
        
        await expect(page.locator('#emptyProperties')).toBeVisible();
        await expect(page.locator('#statPropTotal')).toHaveText('0');
    });

    test('Citizen visibility of Broker properties', async ({ page }) => {
        // 1. Broker lists a property again
        await page.goto('/login.html');
        await page.fill('#email', brokerEmail);
        await page.fill('#password', password);
        await page.click('#submitBtn');
        await page.click('#propertySidebarBtn');
        await page.click('#inlineAddPropBtn');
        await page.fill('#propTitle', 'Citizen Visible Flat');
        await page.fill('#propPrice', '12000');
        await page.fill('#propLocation', 'Industrial Area');
        await page.click('#savePropBtn');
        await page.click('#logoutBtn');
        await page.waitForURL('**/index.html');

        // 2. Citizen Signup & View
        await page.goto('/signup.html');
        await page.click('#cardCitizen');
        await page.fill('#firstName', 'Average');
        await page.fill('#lastName', 'Joe');
        await page.fill('#email', citizenEmail);
        await page.fill('#phoneNumber', '8888888888');
        await page.fill('#password', password);
        await page.fill('#confirmPassword', password);
        await page.click('#submitBtn');
        await page.waitForSelector('#otpCode');
        
        const otp = await getOTP(citizenEmail);
        await page.fill('#otpCode', otp);
        await page.click('#verifyBtn');
        await page.waitForURL('**/dashboard.html');
        await expect(page.locator('#userSubtitle')).toContainText('Welcome back');

        // Check Properties tab as citizen
        await page.click('#propertySidebarBtn');
        await expect(page.locator('#propertiesGrid')).toContainText('Citizen Visible Flat');
        // Broker name is shown in the detail modal, not the grid card
        await page.locator('#propertiesGrid button:has-text("View Details")').first().click();
        await expect(page.locator('#detailBrokerName')).toContainText('Rich Estate');
    });
});
