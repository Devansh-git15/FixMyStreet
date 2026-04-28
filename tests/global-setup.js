// tests/global-setup.js
// Runs once before all tests — logs in as admin and saves the session state to disk.

const { chromium } = require('@playwright/test');
const path = require('path');
const fs = require('fs');

module.exports = async function globalSetup() {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page    = await context.newPage();

  await page.request.post('http://localhost:3000/api/auth/login', {
    data: { email: 'admin@fixmystreet.com', password: 'admin123' }
  });

  // Save the auth state (cookies + localStorage) to a file
  const statePath = path.join(__dirname, 'helpers', 'admin-state.json');
  await context.storageState({ path: statePath });

  console.log('✅ Admin session saved to', statePath);
  await browser.close();
};
