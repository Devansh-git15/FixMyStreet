/**
 * Load .env only when the file exists (local dev).
 * On Render, variables come from Dashboard → Environment (process.env), not .env.
 */
const fs = require("fs");
const path = require("path");

function loadEnvironment() {
  const envPath = path.join(__dirname, ".env");

  if (fs.existsSync(envPath)) {
    const result = require("dotenv").config({ path: envPath, quiet: true });
    const count = result.parsed ? Object.keys(result.parsed).length : 0;
    console.log(`[ENV] Loaded ${count} variable(s) from .env`);
    return;
  }

  if (process.env.RENDER) {
    console.log("[ENV] Running on Render — using Dashboard → Environment (no .env file needed).");
    return;
  }

  // Local run without .env: still try default dotenv path quietly
  require("dotenv").config({ quiet: true });
}

module.exports = { loadEnvironment };
