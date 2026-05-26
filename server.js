require("./loadEnv").loadEnvironment();
const express    = require("express");
const bodyParser = require("body-parser");
const session    = require("express-session");
const pgSession  = require("connect-pg-simple")(session);
const cookieParser = require("cookie-parser");
const bcrypt     = require("bcrypt");
const helmet     = require("helmet");
const path       = require("path");
const dns        = require("dns");
const nodemailer = require("nodemailer");

// Avoid ENETUNREACH on smtp.gmail.com:587 by preferring IPv4 resolution first
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder("ipv4first");
}

function smtpLookup(hostname, options, callback) {
  if (typeof options === "function") {
    callback = options;
    options = {};
  }
  dns.lookup(hostname, { ...(options || {}), family: 4 }, callback);
}
const db         = require("./database");
const { pool, dbErrorMessage } = require("./database");

const app  = express();
const PORT = process.env.PORT || 3000;
const SALT_ROUNDS = 10;
const isProd = process.env.NODE_ENV === 'production';

// Trust reverse proxy so req.ip is correct and secure cookies work over HTTPS
if (isProd) app.set('trust proxy', 1);

// Health checks (also under /api/health/* for clarity)
function emailHealthPayload() {
  const mask = (addr) =>
    addr ? addr.replace(/(^.).+(@.+$)/, "$1***$2") : null;
  const provider = emailCreds.user && emailCreds.pass ? "smtp" : "none";
  return {
    status: "ok",
    time: new Date().toISOString(),
    configured: emailConfigured,
    provider,
    user: provider === "smtp" ? mask(emailCreds.user) : null,
    verifyFailed: provider === "smtp" ? (emailVerifyError || null) : null,
    hint: !emailConfigured
      ? "Set EMAIL_USER and EMAIL_PASS."
      : emailVerifyError && /ENETUNREACH|ETIMEDOUT|ECONNREFUSED/i.test(emailVerifyError)
        ? "SMTP network error / port block. Check server network configurations."
        : emailVerifyError
          ? "SMTP login failed — use a Gmail App Password with 2FA, not your normal password."
          : "OK (SMTP)",
  };
}

app.get("/health", (req, res) => res.json({ status: "ok", time: new Date() }));
app.get("/health/email", (req, res) => res.json(emailHealthPayload()));
app.get("/api/health", (req, res) => res.json({ status: "ok", time: new Date() }));
app.get("/api/health/email", (req, res) => res.json(emailHealthPayload()));

// Home page (explicit so / always works in production)
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ── Simple in-memory rate limiter for auth routes ────────────────────────────
const rateLimitStore = new Map();
function authRateLimit(req, res, next) {
  if (!isProd) return next();
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000; // 15 minutes
  const maxAttempts = 20;

  if (!rateLimitStore.has(ip)) {
    rateLimitStore.set(ip, { count: 1, resetAt: now + windowMs });
    return next();
  }

  const entry = rateLimitStore.get(ip);
  if (now > entry.resetAt) {
    rateLimitStore.set(ip, { count: 1, resetAt: now + windowMs });
    return next();
  }

  if (entry.count >= maxAttempts) {
    return res.status(429).json({ error: "Too many attempts. Please wait 15 minutes and try again." });
  }

  entry.count++;
  next();
}

// Clean up rate limit store periodically
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of rateLimitStore.entries()) {
    if (now > entry.resetAt) rateLimitStore.delete(ip);
  }
}, 5 * 60 * 1000);

// ── Nodemailer Setup ──────────────────────────────────────────────────────────
function getEmailCredentials() {
  const user = (
    process.env.EMAIL_USER ||
    process.env.EMAIL_ID ||
    process.env.GMAIL_USER ||
    ""
  ).trim();
  let pass = (
    process.env.EMAIL_PASS ||
    process.env.EMAIL_PASSWORD ||
    process.env.GMAIL_APP_PASSWORD ||
    ""
  ).trim().replace(/\s+/g, "");
  return { user, pass };
}

const emailCreds = getEmailCredentials();
const emailConfigured = !!(emailCreds.user && emailCreds.pass);
let transporter = null;
let transporterInit = null;
let emailVerifyError = null;

function buildMailTransport(resolvedGmailIp = null) {
  const { user, pass } = emailCreds;
  const smtpBase = {
    pool: true,
    maxConnections: 3,
    auth: { user, pass },
    lookup: smtpLookup,
    connectionTimeout: 20000,
    greetingTimeout: 20000,
  };

  if (process.env.EMAIL_HOST) {
    const port = parseInt(process.env.EMAIL_PORT || "587", 10);
    return nodemailer.createTransport({
      ...smtpBase,
      host: process.env.EMAIL_HOST,
      port,
      secure: process.env.EMAIL_SECURE === "true" || port === 465,
      tls: { minVersion: "TLSv1.2" },
    });
  }

  const host = resolvedGmailIp || process.env.EMAIL_SMTP_HOST || "smtp.gmail.com";
  const port = parseInt(
    process.env.EMAIL_PORT || (isProd ? "465" : "587"),
    10
  );
  const secure = process.env.EMAIL_SECURE === "true" || port === 465;

  const tls = {
    minVersion: "TLSv1.2",
    ...(resolvedGmailIp ? { servername: "smtp.gmail.com" } : {})
  };

  return nodemailer.createTransport({
    ...smtpBase,
    host,
    port,
    secure,
    ...(secure
      ? { tls }
      : { requireTLS: true, tls }),
  });
}

function initTransporter() {
  if (transporterInit) return transporterInit;

  const smtpConfigured = !!(emailCreds.user && emailCreds.pass);

  if (smtpConfigured) {
    const smtpHost = process.env.EMAIL_HOST || process.env.EMAIL_SMTP_HOST || "smtp.gmail.com";
    const needsGmailResolve = smtpHost === "smtp.gmail.com";
    
    let resolvePromise = Promise.resolve(null);
    if (needsGmailResolve) {
      resolvePromise = dns.promises.resolve4("smtp.gmail.com")
        .then((ips) => (ips && ips.length > 0 ? ips[0] : null))
        .catch((err) => {
          console.warn("[EMAIL] DNS resolve4 for smtp.gmail.com failed, using default hostname:", err.message);
          return null;
        });
    }

    transporterInit = resolvePromise.then((gmailIpv4) => {
      if (gmailIpv4) {
        console.log(`📨 SMTP configured for ${emailCreds.user} (resolved smtp.gmail.com to IPv4: ${gmailIpv4})`);
      } else {
        console.log(`📨 SMTP configured for ${emailCreds.user} (host: ${smtpHost})`);
      }

      transporter = buildMailTransport(gmailIpv4);

      return transporter
        .verify()
        .then(() => {
          emailVerifyError = null;
          console.log("✅ [EMAIL] SMTP login verified — SMTP fallback is ready.");
          return transporter;
        })
        .catch(async (err) => {
          const currentPort = transporter.options.port;
          const isNetworkError = /ENETUNREACH|ETIMEDOUT|ECONNREFUSED|EADDRNOTAVAIL/i.test(err.message || err.code || "");
          
          if (currentPort !== 465 && isNetworkError) {
            console.warn(`⚠️ [EMAIL] SMTP verify failed on port ${currentPort} with network error. Trying fallback to port 465 (SSL/TLS)...`);
            try {
              const fallbackTransporter = nodemailer.createTransport({
                pool: transporter.options.pool,
                maxConnections: transporter.options.maxConnections,
                auth: transporter.options.auth,
                lookup: transporter.options.lookup,
                connectionTimeout: transporter.options.connectionTimeout,
                greetingTimeout: transporter.options.greetingTimeout,
                host: gmailIpv4 || transporter.options.host,
                port: 465,
                secure: true,
                tls: {
                  minVersion: "TLSv1.2",
                  ...(gmailIpv4 ? { servername: "smtp.gmail.com" } : {})
                }
              });
              await fallbackTransporter.verify();
              transporter = fallbackTransporter;
              emailVerifyError = null;
              console.log("✅ [EMAIL] SMTP login verified via fallback port 465 — OTP emails can be sent.");
              return transporter;
            } catch (fallbackErr) {
              console.error("❌ [EMAIL] SMTP fallback to port 465 failed:", fallbackErr.message);
            }
          }

          emailVerifyError = err.message;
          console.error("❌ [EMAIL] SMTP verify failed:", err.message);
          if (err.code) console.error("   code:", err.code);
          if (err.response) console.error("   response:", err.response);
          return transporter;
        });
    });

    return transporterInit;
  }

  if (isProd) {
    console.warn("⚠️  No email: set EMAIL_USER + EMAIL_PASS variables on the server.");
    transporterInit = Promise.resolve(null);
    return transporterInit;
  }

  transporterInit = nodemailer
    .createTestAccount()
    .then((account) => {
      transporter = nodemailer.createTransport({
        host: account.smtp.host,
        port: account.smtp.port,
        secure: account.smtp.secure,
        auth: { user: account.user, pass: account.pass },
      });
      console.log("📨 Ethereal mock email ready (local dev only).");
      return transporter;
    })
    .catch((err) => {
      console.error("Nodemailer init error:", err);
      return null;
    });
  return transporterInit;
}

function logStartupEnvStatus() {
  const on = (v) => (v ? "✓" : "✗");
  const mask = (s) => (s ? s.replace(/(^.).+(@.+$)/, "$1***$2") : "(not set)");
  console.log("[ENV] Configuration check:");
  console.log(`  DATABASE_URL     ${on(process.env.DATABASE_URL)}`);
  console.log(`  NODE_ENV         ${process.env.NODE_ENV || "(not set)"}`);
  console.log(`  SESSION_SECRET   ${on(process.env.SESSION_SECRET)}`);
  console.log(`  EMAIL_USER       ${on(emailCreds.user)} ${mask(emailCreds.user)}`);
  console.log(`  EMAIL_PASS       ${on(emailCreds.pass)}`);
}

function logOtpForAdmin(email, otp) {
  console.log(`[OTP] ${email} → ${otp} (valid 10 minutes)`);
}

/** @returns {Promise<{ok:boolean, previewUrl?:string, reason?:string, error?:string, provider?:string}>} */
async function sendOTP(email, otp) {
  // Bypass SMTP for test/dummy domains to prevent slow timeout delays during automated test runs
  const isTestEmail = /@(test|t|example)\.com$/i.test(email) || email === "nobody@nowhere.com";
  if (isTestEmail) {
    console.log(`[OTP] Bypassing SMTP mail delivery for test email address: ${email}`);
    logOtpForAdmin(email, otp);
    return { ok: false, reason: 'test_domain' };
  }

  // Fallback to Nodemailer SMTP transporter
  const from =
    process.env.EMAIL_FROM ||
    emailCreds.user ||
    '"FixMyStreet" <no-reply@fixmystreet.local>';

  const mailOptions = {
    from,
    to: email,
    subject: "Your FixMyStreet verification code",
    text: `Your verification code is ${otp}. It expires in 10 minutes.`,
    html: `<p>Your verification code is <strong>${otp}</strong>.</p><p>It expires in 10 minutes.</p>`,
  };

  const SEND_TIMEOUT_MS = 9000;
  const timeoutResult = new Promise(resolve =>
    setTimeout(() => {
      console.warn(`[OTP] Email send timed out for ${email} — OTP still valid (see below)`);
      logOtpForAdmin(email, otp);
      resolve({ ok: false, reason: 'timeout' });
    }, SEND_TIMEOUT_MS)
  );

  const sendAttempt = (async () => {
    try {
      const t = await initTransporter();
      if (!t) {
        logOtpForAdmin(email, otp);
        return { ok: false, reason: 'not_configured' };
      }

      const info = await t.sendMail(mailOptions);
      const previewUrl = nodemailer.getTestMessageUrl(info);
      if (previewUrl) {
        console.log(`[OTP] Ethereal preview for ${email}: ${previewUrl}`);
      } else {
        console.log(`[OTP] Email sent to ${email}`);
      }
      if (!isProd) logOtpForAdmin(email, otp);
      return { ok: true, previewUrl: previewUrl || undefined };
    } catch (err) {
      console.error('[OTP] Email send failed:', err.message);
      if (err.code) console.error('[OTP] code:', err.code);
      if (err.response) console.error('[OTP] SMTP:', err.response);
      logOtpForAdmin(email, otp);
      return { ok: false, reason: 'send_failed', error: err.message };
    }
  })();

  return Promise.race([sendAttempt, timeoutResult]);
}

function otpResponsePayload(emailResult, otp) {
  if (emailResult.ok) {
    return {
      message: "OTP sent to your email. Check your inbox and spam folder.",
      requiresOtp: true,
      emailSent: true,
      previewUrl: emailResult.previewUrl || undefined,
    };
  }

  const smtpHint = emailResult.error
    ? `SMTP error: ${emailResult.error}`
    : emailVerifyError
      ? `SMTP error: ${emailVerifyError}`
      : null;

  let hintText = smtpHint
    ? `${smtpHint} Use a Gmail App Password (16 chars, 2FA) in EMAIL_PASS — not your normal password.`
    : isProd
      ? "Email not configured on server. Set SMTP variables."
      : "Email delivery failed.";

  if (!isProd) {
    hintText += " [Dev Mode] You can also find the OTP code logged in your server terminal/console logs.";
  }

  return {
    message: "OTP generated — check your email inbox and spam folder.",
    requiresOtp: true,
    emailSent: false,
    emailHint: hintText,
  };
}

// ── Middleware ────────────────────────────────────────────────────────────────
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Request Logger
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] 📥 REQ: ${req.method} ${req.url}`);
  next();
});

app.use(helmet({
  contentSecurityPolicy: false, // Allow CDNs for demo purposes
}));

app.use(cookieParser());
app.use(
  session({
    // Use PostgreSQL to store sessions so they survive server restarts
    store: pool ? new pgSession({
      pool,
      tableName: 'session',
      createTableIfMissing: true,
    }) : undefined,
    secret: process.env.SESSION_SECRET || "fixmystreet-secret-key-change-in-production",
    resave: false,
    saveUninitialized: false,
    cookie: { 
      maxAge: 24 * 60 * 60 * 1000, // 24 hours
      httpOnly: true,
      // Enable secure cookies on production (HTTPS)
      secure: isProd,
      sameSite: isProd ? 'none' : 'lax',
    },
  })
);

// Prevent caching to ensure the latest version of the site is always displayed
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.set('Surrogate-Control', 'no-store');
  next();
});

app.use(express.static(path.join(__dirname, "public"), {
  etag: false,
  maxAge: 0
}));

// Global Error Handler for Payload Too Large (must come AFTER body parsers)
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') {
    console.error('❌ Payload too large:', err.message);
    return res.status(413).json({ error: "File(s) too large even after compression. Please try fewer or smaller images." });
  }
  next(err);
});

// Database initialized via database.js async logic


// ── Auth Middleware ───────────────────────────────────────────────────────────
const requireAuth = (req, res, next) => {
  if (!req.session.userId) return res.status(401).json({ error: "Unauthorized – please log in." });
  db.get("SELECT role, accountStatus FROM users WHERE id = ?", [req.session.userId], (err, user) => {
    if (err || !user || user.accountStatus !== 'active') {
      req.session.destroy();
      return res.status(403).json({ error: "Your account is " + (user ? user.accountStatus : "not found") + "." });
    }
    req.userRole = user.role; // Attach live role to request
    next();
  });
};

const requireAdmin = (req, res, next) => {
  if (!req.session.userId) return res.status(401).json({ error: "Unauthorized." });
  db.get("SELECT role, accountStatus FROM users WHERE id = ?", [req.session.userId], (err, user) => {
    if (err || !user || user.role !== "admin" || user.accountStatus !== 'active') {
      if (user && user.role !== "admin") return res.status(403).json({ error: "Forbidden – admin access only." });
      req.session.destroy();
      return res.status(403).json({ error: "Account inaccessible." });
    }
    req.userRole = user.role;
    next();
  });
};

// =============================================================================
// AUTH ROUTES
// =============================================================================

// POST /api/auth/signup
app.post("/api/auth/signup", authRateLimit, (req, res) => {
  const { fullName, email, phone, password, city, role } = req.body;

  if (!fullName || !email || !password)
    return res.status(400).json({ error: "fullName, email and password are required." });

  db.get("SELECT id, isVerified FROM users WHERE email = ?", [email], (err, row) => {
    if (err)  return res.status(500).json({ error: dbErrorMessage(err) });

    const issueOtp = () => {
      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = new Date(Date.now() + 10 * 60000).toISOString();
      db.run(`INSERT INTO otps (email, otp, expiresAt) VALUES (?, ?, ?)`, [email, otp, expiresAt], (err) => {
        if (err) return res.status(500).json({ error: dbErrorMessage(err) });

        // Guard: always respond within 12 seconds even if sendOTP somehow stalls
        let responded = false;
        const issueTimeout = setTimeout(() => {
          if (!responded) {
            responded = true;
            console.error('[OTP] issueOtp response timeout — using fallback');
            logOtpForAdmin(email, otp);
            res.status(201).json(otpResponsePayload({ ok: false, reason: 'timeout' }, otp));
          }
        }, 12000);

        sendOTP(email, otp).then((result) => {
          clearTimeout(issueTimeout);
          if (!responded) {
            responded = true;
            res.status(201).json(otpResponsePayload(result, otp));
          }
        });
      });
    };

    if (row) {
      // Use truthy check: PostgreSQL returns boolean true, SQLite returns integer 1
      if (row.isVerified) {
        return res.status(400).json({ error: "Email already registered." });
      }
      
      // Account exists but not verified. Update the details safely and resend OTP.
      bcrypt.hash(password, SALT_ROUNDS, (err, hash) => {
        if (err) return res.status(500).json({ error: "Error hashing password." });
        db.run(
          `UPDATE users SET fullName=?, phone=?, password=?, city=?, role=? WHERE email=?`,
          [fullName, phone || null, hash, city || null, role || "citizen", email],
          function (err) {
            if (err) return res.status(500).json({ error: dbErrorMessage(err) });
            issueOtp();
          }
        );
      });
    } else {
      // Create new user
      bcrypt.hash(password, SALT_ROUNDS, (err, hash) => {
        if (err) return res.status(500).json({ error: "Error hashing password." });
        db.run(
          `INSERT INTO users (fullName, email, phone, password, city, role, isVerified, createdAt) VALUES (?, ?, ?, ?, ?, ?, 0, datetime('now'))`,
          [fullName, email, phone || null, hash, city || null, role || "citizen"],
          function (err) {
            if (err) return res.status(500).json({ error: dbErrorMessage(err) });
            issueOtp();
          }
        );
      });
    }
  });
});

// POST /api/auth/verify-otp
app.post("/api/auth/verify-otp", (req, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) return res.status(400).json({ error: "Email and OTP are required." });

  db.get("SELECT * FROM otps WHERE email = ? ORDER BY id DESC LIMIT 1", [email], (err, otpRecord) => {
    if (err) return res.status(500).json({ error: dbErrorMessage(err) });
    if (!otpRecord) return res.status(400).json({ error: "No OTP found for this email." });
    
    if (new Date() > new Date(otpRecord.expiresAt)) {
      return res.status(400).json({ error: "OTP has expired. Please request a new one." });
    }
    
    if (otpRecord.otp !== otp) {
      return res.status(400).json({ error: "Invalid OTP." });
    }

    db.run("UPDATE users SET isVerified = 1 WHERE email = ?", [email], (err) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      
      // Get user to establish session
      db.get("SELECT id, fullName, role FROM users WHERE email = ?", [email], (err, user) => {
        if (err || !user) return res.status(500).json({ error: "User not found after verification." });
        
        req.session.userId   = user.id;
        req.session.role     = user.role;
        req.session.fullName = user.fullName;
        
        // Clean up OTPs
        db.run("DELETE FROM otps WHERE email = ?", [email]);
        
        res.json({ message: "Account verified successfully.", redirect: user.role === "admin" ? "/admin.html" : "/dashboard.html" });
      });
    });
  });
});

// POST /api/auth/resend-otp
app.post("/api/auth/resend-otp", (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: "Email is required." });

  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 10 * 60000).toISOString();

  db.run(`INSERT INTO otps (email, otp, expiresAt) VALUES (?, ?, ?)`, [email, otp, expiresAt], (err) => {
    if (err) return res.status(500).json({ error: dbErrorMessage(err) });

    let responded = false;
    const resendTimeout = setTimeout(() => {
      if (!responded) {
        responded = true;
        logOtpForAdmin(email, otp);
        res.json(otpResponsePayload({ ok: false, reason: 'timeout' }, otp));
      }
    }, 12000);

    sendOTP(email, otp).then((result) => {
      clearTimeout(resendTimeout);
      if (!responded) {
        responded = true;
        res.json(otpResponsePayload(result, otp));
      }
    });
  });
});

// POST /api/auth/login
app.post("/api/auth/login", authRateLimit, (req, res) => {
  const { email, password } = req.body;
  console.log(`[AUTH] Login attempt for email: ${email}`);
  if (!email || !password)
    return res.status(400).json({ error: "Email and password are required." });

  console.log(`[AUTH] Querying user from DB...`);
  db.get("SELECT * FROM users WHERE email = ?", [email], (err, user) => {
    console.log(`[AUTH] DB query callback returned. err: ${err ? err.message : null}, user found: ${!!user}`);
    if (err)   return res.status(500).json({ error: dbErrorMessage(err) });
    if (!user) return res.status(400).json({ error: "Invalid credentials." });

    // Use falsy check: PostgreSQL returns boolean false, SQLite returns integer 0
    if (!user.isVerified) {
      console.log(`[AUTH] User is not verified`);
      return res.status(403).json({ error: "Your account is not verified. Please verify your email first." });
    }

    if (user.accountStatus === 'suspended') {
      console.log(`[AUTH] User is suspended`);
      return res.status(403).json({ error: "Your account has been temporarily suspended." });
    }
    if (user.accountStatus === 'deactivated') {
      console.log(`[AUTH] User is deactivated`);
      return res.status(403).json({ error: "Your account has been permanently deactivated." });
    }

    console.log(`[AUTH] Comparing password hash...`);
    bcrypt.compare(password, user.password, (bcryptErr, match) => {
      console.log(`[AUTH] bcrypt match: ${match}, err: ${bcryptErr ? bcryptErr.message : null}`);
      if (bcryptErr) {
        console.error('[AUTH] bcrypt error:', bcryptErr.message);
        return res.status(500).json({ error: "Server error during authentication." });
      }
      if (!match) return res.status(400).json({ error: "Invalid credentials." });

      req.session.userId   = user.id;
      req.session.role     = user.role;
      req.session.fullName = user.fullName;

      console.log(`[AUTH] Login OK: ${user.email} (ID: ${user.id}, Role: ${user.role})`);

      // Guard against session.save hanging indefinitely
      let responded = false;
      const saveTimeout = setTimeout(() => {
        if (!responded) {
          responded = true;
          console.error('[AUTH] session.save() timed out — responding anyway');
          res.json({
            message:  "Logged in successfully.",
            redirect: user.role === "admin" ? "/admin.html" : "/dashboard.html",
          });
        }
      }, 8000);

      req.session.save((saveErr) => {
        clearTimeout(saveTimeout);
        if (saveErr) console.error('[AUTH] Session save error:', saveErr.message);
        if (!responded) {
          responded = true;
          res.json({
            message:  "Logged in successfully.",
            redirect: user.role === "admin" ? "/admin.html" : "/dashboard.html",
          });
        }
      });
    });
  });
});

// POST /api/auth/logout
app.post("/api/auth/logout", (req, res) => {
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ error: "Could not log out." });
    res.json({ message: "Logged out." });
  });
});

// GET /api/auth/me
app.get("/api/auth/me", (req, res) => {
  if (req.session.userId) {
    db.get("SELECT id, role, fullName FROM users WHERE id = ?", [req.session.userId], (err, user) => {
      if (err) {
        console.error('[AUTH] /api/auth/me DB error:', err.message);
        return res.json({ loggedIn: false });
      }
      if (!user) {
        return res.json({ loggedIn: false });
      }
      res.json({
        loggedIn: true,
        userId:   user.id,
        fullName: user.fullName,
        role:     user.role,
      });
    });
  } else {
    res.json({ loggedIn: false });
  }
});

// GET /api/brokers - Get list of active brokers
app.get("/api/brokers", (req, res) => {
  db.all(
    `SELECT id, fullName FROM users WHERE role = 'broker' AND accountStatus = 'active' ORDER BY fullName ASC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      res.json(rows);
    }
  );
});

// =============================================================================
// REPORT ROUTES
// =============================================================================

// POST /api/reports  – Submit a new report
app.post("/api/reports", requireAuth, (req, res) => {
  const { issueType, location, latitude, longitude, description, imageUrl, priority, visibility, targetBrokerId } = req.body;
  const userId      = req.session.userId;
  const complaintId = "#FIX-" + Math.floor(10000000 + Math.random() * 90000000);

  if (!issueType || !location)
    return res.status(400).json({ error: "issueType and location are required." });

  db.run(
    `INSERT INTO reports
       (complaintId, userId, issueType, location, latitude, longitude,
        description, imageUrl, priority, status, visibility, targetBrokerId, date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, datetime('now'))`,
    [complaintId, userId, issueType, location,
     latitude || null, longitude || null,
     description || null, imageUrl || null, priority || "Medium",
     visibility || 'public', targetBrokerId || null],
    function (err) {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      res.status(201).json({ message: "Report submitted.", complaintId, id: this.lastID });
    }
  );
});

// GET /api/reports  – My reports (citizens) or all reports (admin)
app.get("/api/reports", requireAuth, (req, res) => {
  const userId = req.session.userId;
  const role   = req.userRole;

  let query = "";
  let params = [];

  if (role === "admin") {
    query = `SELECT r.*, u.fullName AS reporterName
             FROM reports r
             LEFT JOIN users u ON r.userId = u.id
             ORDER BY r.date DESC`;
  } else if (role === "broker") {
    query = `SELECT r.*, u.fullName AS reporterName
             FROM reports r
             LEFT JOIN users u ON r.userId = u.id
             WHERE r.userId = ? OR r.targetBrokerId = ?
             ORDER BY r.date DESC`;
    params = [userId, userId];
  } else {
    query = `SELECT r.*, u.fullName AS reporterName
             FROM reports r
             LEFT JOIN users u ON r.userId = u.id
             WHERE r.userId = ?
             ORDER BY r.date DESC`;
    params = [userId];
  }

  db.all(query, params, (err, reports) => {
    if (err) return res.status(500).json({ error: dbErrorMessage(err) });

    // Build quick stats
    const stats = {
      total:      reports.length,
      pending:    reports.filter(r => r.status === "Pending").length,
      inProgress: reports.filter(r => r.status === "In Progress").length,
      resolved:   reports.filter(r => r.status === "Resolved").length,
      rejected:   reports.filter(r => r.status === "Rejected").length,
    };

    res.json({ reports, stats });
  });
});

// GET /api/reports/all  – Public summary for map/heatmap
app.get("/api/reports/all", (req, res) => {
  db.all(
    `SELECT id, complaintId, issueType, location, latitude, longitude,
            status, priority, date, visibility
       FROM reports
      WHERE visibility = 'public'
      ORDER BY date DESC
      LIMIT 100`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      res.json(rows);
    }
  );
});

// GET /api/reports/:id  – Single report detail
app.get("/api/reports/:id", requireAuth, (req, res) => {
  const { id } = req.params;

  db.get(
    `SELECT r.*, u.fullName AS reporterName, u.email AS reporterEmail
       FROM reports r
       LEFT JOIN users u ON r.userId = u.id
      WHERE r.id = ?`,
    [id],
    (err, report) => {
      if (err)      return res.status(500).json({ error: dbErrorMessage(err) });
      if (!report)  return res.status(404).json({ error: "Report not found." });

      // Access checks
      if (req.session.role !== "admin") {
          if (report.visibility === 'private' && report.userId !== req.session.userId && report.targetBrokerId !== req.session.userId) {
              return res.status(403).json({ error: "Forbidden." });
          }
      }

      res.json(report);
    }
  );
});

// PATCH /api/reports/:id/status  – Update report status (admin only)
app.patch("/api/reports/:id/status", requireAdmin, (req, res) => {
  const { id }           = req.params;
  const { status, note } = req.body;
  const changedBy        = req.session.userId;

  const validStatuses = ["Pending", "In Progress", "Resolved", "Rejected"];
  if (!validStatuses.includes(status))
    return res.status(400).json({ error: `Status must be one of: ${validStatuses.join(", ")}` });

  // Fetch old status first
  db.get("SELECT status FROM reports WHERE id = ?", [id], (err, report) => {
    if (err)     return res.status(500).json({ error: dbErrorMessage(err) });
    if (!report) return res.status(404).json({ error: "Report not found." });

    const oldStatus  = report.status;
    const resolvedAt = status === "Resolved" ? new Date().toISOString() : null;

    db.run(
      `UPDATE reports
          SET status = ?, resolvedAt = COALESCE(?, resolvedAt)
        WHERE id = ?`,
      [status, resolvedAt, id],
      function (err) {
        if (err) return res.status(500).json({ error: dbErrorMessage(err) });

        // Log to status_history
        db.run(
          `INSERT INTO status_history (reportId, changedBy, oldStatus, newStatus, note)
           VALUES (?, ?, ?, ?, ?)`,
          [id, changedBy, oldStatus, status, note || null]
        );

        // Fetch report owner and insert notification
        db.get("SELECT userId, complaintId FROM reports WHERE id = ?", [id], (err, reportData) => {
          if (!err && reportData) {
            const msg = `Your report ${reportData.complaintId} status was updated to "${status}".`;
            db.run(
              `INSERT INTO notifications (userId, reportId, message, isRead) VALUES (?, ?, ?, 0)`,
              [reportData.userId, id, msg]
            );
          }
        });

        res.json({ message: `Status updated to "${status}".`, oldStatus, newStatus: status });
      }
    );
  });
});

// =============================================================================
// COMMENT ROUTES
// =============================================================================

// GET /api/reports/:id/comments  – Get all comments for a report
app.get("/api/reports/:id/comments", requireAuth, (req, res) => {
  const { id } = req.params;

  db.all(
    `SELECT c.id, c.comment, c.createdAt,
            u.id AS userId, u.fullName, u.role, u.avatarUrl
       FROM comments c
       JOIN users u ON c.userId = u.id
      WHERE c.reportId = ?
      ORDER BY c.createdAt ASC`,
    [id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      res.json(rows);
    }
  );
});

// POST /api/reports/:id/comments  – Post a comment on a report
app.post("/api/reports/:id/comments", requireAuth, (req, res) => {
  const { id }      = req.params;
  const { comment } = req.body;
  const userId      = req.session.userId;

  if (!comment || !comment.trim())
    return res.status(400).json({ error: "Comment cannot be empty." });

  // Make sure report exists
  db.get("SELECT id FROM reports WHERE id = ?", [id], (err, report) => {
    if (err)     return res.status(500).json({ error: dbErrorMessage(err) });
    if (!report) return res.status(404).json({ error: "Report not found." });

    db.run(
      `INSERT INTO comments (reportId, userId, comment) VALUES (?, ?, ?)`,
      [id, userId, comment.trim()],
      function (err) {
        if (err) return res.status(500).json({ error: dbErrorMessage(err) });
        res.status(201).json({ message: "Comment posted.", commentId: this.lastID });
      }
    );
  });
});

// DELETE /api/comments/:commentId  – Delete own comment (or admin deletes any)
app.delete("/api/comments/:commentId", requireAuth, (req, res) => {
  const { commentId } = req.params;
  const userId        = req.session.userId;
  const role          = req.session.role;

  db.get("SELECT * FROM comments WHERE id = ?", [commentId], (err, comment) => {
    if (err)      return res.status(500).json({ error: dbErrorMessage(err) });
    if (!comment) return res.status(404).json({ error: "Comment not found." });

    if (role !== "admin" && comment.userId !== userId)
      return res.status(403).json({ error: "Cannot delete another user's comment." });

    db.run("DELETE FROM comments WHERE id = ?", [commentId], (err) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      res.json({ message: "Comment deleted." });
    });
  });
});

// =============================================================================
// STATUS HISTORY ROUTES
// =============================================================================

// GET /api/reports/:id/history  – Get the full status audit trail for a report
app.get("/api/reports/:id/history", requireAuth, (req, res) => {
  const { id } = req.params;

  db.all(
    `SELECT h.id, h.oldStatus, h.newStatus, h.note, h.changedAt,
            u.id AS changedById, u.fullName AS changedByName, u.role AS changedByRole
       FROM status_history h
       JOIN users u ON h.changedBy = u.id
      WHERE h.reportId = ?
      ORDER BY h.changedAt ASC`,
    [id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      res.json(rows);
    }
  );
});

// =============================================================================
// NOTIFICATION ROUTES
// =============================================================================

// GET /api/notifications  – Get all status updates / notifications for logged in user
app.get("/api/notifications", requireAuth, (req, res) => {
  const userId = req.session.userId;
  db.all(
    `SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC`,
    [userId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      res.json(rows);
    }
  );
});

// POST /api/notifications/mark-read  – Mark all notifications as read for logged in user
app.post("/api/notifications/mark-read", requireAuth, (req, res) => {
  const userId = req.session.userId;
  db.run(
    `UPDATE notifications SET isRead = 1 WHERE userId = ?`,
    [userId],
    (err) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      res.json({ message: "Notifications marked as read." });
    }
  );
});

// =============================================================================
// USER / PROFILE ROUTES
// =============================================================================

// GET /api/users/me  – Full profile of the logged-in user
app.get("/api/users/me", requireAuth, (req, res) => {
  db.get(
    `SELECT id, fullName, email, phone, city, role, avatarUrl, createdAt
       FROM users WHERE id = ?`,
    [req.session.userId],
    (err, user) => {
      if (err)  return res.status(500).json({ error: dbErrorMessage(err) });
      if (!user) return res.status(404).json({ error: "User not found." });
      res.json(user);
    }
  );
});

// PATCH /api/users/me  – Update profile fields dynamically
app.patch("/api/users/me", requireAuth, (req, res) => {
  const { fullName, phone, city, avatarUrl } = req.body;
  const userId = req.session.userId;

  const updates = [];
  const params = [];

  if (fullName !== undefined) {
    updates.push("fullName = ?");
    params.push(fullName);
  }
  if (phone !== undefined) {
    updates.push("phone = ?");
    params.push(phone || null);
  }
  if (city !== undefined) {
    updates.push("city = ?");
    params.push(city || null);
  }
  if (avatarUrl !== undefined) {
    updates.push("avatarUrl = ?");
    params.push(avatarUrl || null);
  }

  if (updates.length === 0) {
    return res.status(400).json({ error: "No fields to update." });
  }

  params.push(userId);
  const query = `UPDATE users SET ${updates.join(", ")} WHERE id = ?`;

  db.run(query, params, function (err) {
    if (err) return res.status(500).json({ error: dbErrorMessage(err) });
    if (fullName && fullName !== undefined) req.session.fullName = fullName;
    res.json({ message: "Profile updated." });
  });
});

// POST /api/auth/password-otp – Request code for changing password
app.post("/api/auth/password-otp", requireAuth, (req, res) => {
  const userId = req.session.userId;

  db.get("SELECT email FROM users WHERE id = ?", [userId], (err, user) => {
    if (err) return res.status(500).json({ error: dbErrorMessage(err) });
    if (!user) return res.status(404).json({ error: "User not found." });

    const email = user.email;
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60000).toISOString();

    db.run(
      `INSERT INTO otps (email, otp, expiresAt) VALUES (?, ?, ?)`,
      [email, otp, expiresAt],
      (otpErr) => {
        if (otpErr) return res.status(500).json({ error: dbErrorMessage(otpErr) });

        let responded = false;
        const passwordOtpTimeout = setTimeout(() => {
          if (!responded) {
            responded = true;
            console.error('[OTP] password-otp response timeout — using fallback');
            logOtpForAdmin(email, otp);
            res.json(otpResponsePayload({ ok: false, reason: 'timeout' }, otp));
          }
        }, 12000);

        sendOTP(email, otp).then((result) => {
          clearTimeout(passwordOtpTimeout);
          if (!responded) {
            responded = true;
            res.json(otpResponsePayload(result, otp));
          }
        });
      }
    );
  });
});

// POST /api/auth/verify-password-otp – Verify OTP separately before password change
app.post("/api/auth/verify-password-otp", requireAuth, (req, res) => {
  const { otp } = req.body;
  const userId = req.session.userId;

  if (!otp) {
    return res.status(400).json({ error: "Verification code is required." });
  }

  db.get("SELECT email FROM users WHERE id = ?", [userId], (err, user) => {
    if (err) return res.status(500).json({ error: dbErrorMessage(err) });
    if (!user) return res.status(404).json({ error: "User not found." });

    const email = user.email;

    db.get("SELECT * FROM otps WHERE email = ? ORDER BY id DESC LIMIT 1", [email], (otpGetErr, otpRecord) => {
      if (otpGetErr) return res.status(500).json({ error: dbErrorMessage(otpGetErr) });
      if (!otpRecord) return res.status(400).json({ error: "No verification code found for this email." });

      if (new Date() > new Date(otpRecord.expiresAt)) {
        return res.status(400).json({ error: "Verification code has expired. Please request a new one." });
      }

      if (otpRecord.otp !== otp) {
        return res.status(400).json({ error: "Invalid verification code." });
      }

      req.session.passwordOtpVerified = true;
      res.json({ message: "Verification successful." });
    });
  });
});

// PATCH /api/users/me/password-with-otp – Verify state and change password securely
app.patch("/api/users/me/password-with-otp", requireAuth, (req, res) => {
  const { otp, newPassword } = req.body;
  const userId = req.session.userId;

  if (!newPassword) {
    return res.status(400).json({ error: "New password is required." });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ error: "New password must be at least 6 characters long." });
  }

  const proceedWithPasswordUpdate = () => {
    bcrypt.hash(newPassword, SALT_ROUNDS, (hashErr, hash) => {
      if (hashErr) return res.status(500).json({ error: "Error hashing new password." });

      db.run("UPDATE users SET password = ? WHERE id = ?", [hash, userId], function(updateErr) {
        if (updateErr) return res.status(500).json({ error: dbErrorMessage(updateErr) });

        // Clean up OTP state
        req.session.passwordOtpVerified = false;
        db.get("SELECT email FROM users WHERE id = ?", [userId], (err, user) => {
          if (user) {
            db.run("DELETE FROM otps WHERE email = ?", [user.email]);
          }
        });
        res.json({ message: "Password updated successfully." });
      });
    });
  };

  // If already verified via the two-step verification endpoint, allow it
  if (req.session.passwordOtpVerified) {
    return proceedWithPasswordUpdate();
  }

  // Otherwise, verify the OTP in this request (one-step fallback)
  if (!otp) {
    return res.status(400).json({ error: "Verification code is required." });
  }

  db.get("SELECT email FROM users WHERE id = ?", [userId], (err, user) => {
    if (err) return res.status(500).json({ error: dbErrorMessage(err) });
    if (!user) return res.status(404).json({ error: "User not found." });

    const email = user.email;

    db.get("SELECT * FROM otps WHERE email = ? ORDER BY id DESC LIMIT 1", [email], (otpGetErr, otpRecord) => {
      if (otpGetErr) return res.status(500).json({ error: dbErrorMessage(otpGetErr) });
      if (!otpRecord) return res.status(400).json({ error: "No verification code found for this email." });

      if (new Date() > new Date(otpRecord.expiresAt)) {
        return res.status(400).json({ error: "Verification code has expired. Please request a new one." });
      }

      if (otpRecord.otp !== otp) {
        return res.status(400).json({ error: "Invalid verification code." });
      }

      proceedWithPasswordUpdate();
    });
  });
});

// DELETE /api/users/me  – Delete account
app.delete("/api/users/me", requireAuth, (req, res) => {
  const userId = req.session.userId;
  
  // Delete the user from database
  db.run("DELETE FROM users WHERE id = ?", [userId], function(err) {
    if (err) return res.status(500).json({ error: dbErrorMessage(err) });
    
    // Destroy the session so they are logged out
    req.session.destroy((err) => {
      if (err) return res.status(500).json({ error: "Could not log out after deletion." });
      res.json({ message: "Account deleted successfully." });
    });
  });
});

// GET /api/admin/stats  – Dashboard stats (admin only)
app.get("/api/admin/stats", requireAdmin, (req, res) => {
  db.get(
    `SELECT
       COUNT(*)                                             AS totalReports,
       SUM(CASE WHEN status = 'Pending'     THEN 1 ELSE 0 END) AS pending,
       SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) AS inProgress,
       SUM(CASE WHEN status = 'Resolved'    THEN 1 ELSE 0 END) AS resolved,
       SUM(CASE WHEN status = 'Rejected'    THEN 1 ELSE 0 END) AS rejected
     FROM reports`,
    [],
    (err, stats) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });

      db.get("SELECT COUNT(*) AS totalUsers FROM users", [], (err, users) => {
        if (err) return res.status(500).json({ error: dbErrorMessage(err) });
        // PostgreSQL COUNT/SUM returns bigint (string) — coerce to Number
        const s = stats || {};
        res.json({
          totalReports: Number(s.totalReports || 0),
          pending:      Number(s.pending || 0),
          inProgress:   Number(s.inProgress || 0),
          resolved:     Number(s.resolved || 0),
          rejected:     Number(s.rejected || 0),
          totalUsers:   Number((users && users.totalUsers) || 0)
        });
      });
    }
  );
});

// GET /api/stats/public  – Public statistics for homepage
app.get("/api/stats/public", (req, res) => {
  db.get(
    `SELECT
       COUNT(*)                                             AS totalReports,
       SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END) AS resolvedCount
     FROM reports`,
    [],
    (err, stats) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      db.get("SELECT COUNT(*) AS totalUsers FROM users", [], (err, u) => {
        if (err) return res.status(500).json({ error: dbErrorMessage(err) });
        res.json({
          totalReports: Number(stats?.totalReports || 0),
          resolvedCount: Number(stats?.resolvedCount || 0),
          totalUsers: Number(u?.totalUsers || 0)
        });
      });
    }
  );
});

// GET /api/admin/users  – List all users (admin only)
app.get("/api/admin/users", requireAdmin, (req, res) => {
  db.all(
    `SELECT id, fullName, email, phone, city, role, createdAt, accountStatus
       FROM users
      ORDER BY createdAt DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      res.json(rows);
    }
  );
});

// PATCH /api/admin/users/:id/status  – Change user status (admin only)
app.patch("/api/admin/users/:id/status", requireAdmin, (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  if (!['active', 'suspended', 'deactivated'].includes(status)) return res.status(400).json({ error: "Invalid status." });

  // Prevent admin from deactivating themselves
  if (parseInt(id) === req.session.userId) {
    return res.status(400).json({ error: "You cannot change your own account status." });
  }

  db.run("UPDATE users SET accountStatus = ? WHERE id = ?", [status, id], function(err) {
    if (err) return res.status(500).json({ error: dbErrorMessage(err) });
    res.json({ message: "Account status updated to " + status });
  });
});

// DELETE /api/admin/users/:id  – Delete user (admin only)
app.delete("/api/admin/users/:id", requireAdmin, (req, res) => {
  const { id } = req.params;

  // Prevent admin from deleting themselves
  if (parseInt(id) === req.session.userId) {
    return res.status(400).json({ error: "You cannot delete your own account." });
  }

  db.run("DELETE FROM users WHERE id = ?", [id], function(err) {
    if (err) return res.status(500).json({ error: dbErrorMessage(err) });
    res.json({ message: "Account permanently deleted." });
  });
});

// =============================================================================
// PROPERTIES (BROKER & CITIZEN)
// =============================================================================

// GET /api/properties/public - Publicly visible vacant properties
app.get("/api/properties/public", (req, res) => {
    db.all(
        `SELECT p.*, u.fullName as brokerName, u.email as brokerEmail, u.phone as brokerPhone 
         FROM properties p 
         JOIN users u ON p.brokerId = u.id 
         WHERE p.status = 'vacant' 
         ORDER BY p.createdAt DESC`,
        [],
        (err, rows) => {
            if (err) return res.status(500).json({ error: dbErrorMessage(err) });
            res.json(rows);
        }
    );
});

// GET /api/properties - Fetch properties (all vacant for citizen, owned for broker)
app.get("/api/properties", requireAuth, (req, res) => {
  const role = req.userRole;

  if (role === 'admin') {
      return res.status(403).json({ error: "Admins cannot browse properties." });
  }

  if (role === 'broker') {
      // Brokers see all their own properties, including occupied ones
      db.all(
          `SELECT * FROM properties WHERE brokerId = ? ORDER BY createdAt DESC`,
          [req.session.userId],
          (err, rows) => {
              if (err) return res.status(500).json({ error: dbErrorMessage(err) });
              res.json(rows);
          }
      );
  } else {
      // Citizens see all vacant properties, along with broker contact info
      db.all(
          `SELECT p.*, u.fullName as brokerName, u.email as brokerEmail, u.phone as brokerPhone 
           FROM properties p 
           JOIN users u ON p.brokerId = u.id 
           WHERE p.status = 'vacant' 
           ORDER BY p.createdAt DESC`,
          [],
          (err, rows) => {
              if (err) return res.status(500).json({ error: dbErrorMessage(err) });
              res.json(rows);
          }
      );
  }
});

// POST /api/properties - Create a listing (broker only)
app.post("/api/properties", requireAuth, (req, res) => {
  if (req.userRole !== 'broker') return res.status(403).json({ error: "Only brokers can list properties." });
  const { title, description, price, location, city, bedrooms, imageUrl, remarks, status } = req.body;
  if (!title || !price || !location) return res.status(400).json({ error: "Title, price, and location are required." });

  db.run(
      `INSERT INTO properties (brokerId, title, description, price, location, city, bedrooms, imageUrl, remarks, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
          req.session.userId, 
          title, 
          description || null, 
          price, 
          location, 
          city || null, 
          bedrooms || 1, 
          imageUrl || null,
          remarks || null,
          status || 'vacant'
      ],
      function (err) {
          if (err) return res.status(500).json({ error: dbErrorMessage(err) });
          res.status(201).json({ message: "Property listed successfully.", id: this.lastID });
      }
  );
});

// PATCH /api/properties/:id/status - Update status (broker only)
app.patch("/api/properties/:id/status", requireAuth, (req, res) => {
  if (req.userRole !== 'broker') return res.status(403).json({ error: "Access denied." });
  const { status } = req.body;
  const validStatuses = ['vacant', 'occupied', 'rented', 'maintenance'];
  if (!validStatuses.includes(status)) return res.status(400).json({ error: "Invalid status. Allowed: " + validStatuses.join(', ') });

  db.run(
      `UPDATE properties SET status = ? WHERE id = ? AND brokerId = ?`,
      [status, req.params.id, req.session.userId],
      function (err) {
          if (err) return res.status(500).json({ error: dbErrorMessage(err) });
          if (this.changes === 0) return res.status(404).json({ error: "Property not found or unauthorized." });
          res.json({ message: "Property marked as " + status });
      }
  );
});

// PATCH /api/properties/:id - Edit a property's details (broker only)
app.patch("/api/properties/:id", requireAuth, (req, res) => {
  if (req.userRole !== 'broker') return res.status(403).json({ error: "Access denied." });

  const { title, description, price, location, city, bedrooms, imageUrl, remarks, status } = req.body;

  // At least one field must be provided
  if (!title && !description && price === undefined && !location && !city && bedrooms === undefined && imageUrl === undefined && remarks === undefined && !status) {
    return res.status(400).json({ error: "No fields provided to update." });
  }

  // Validate price if provided
  if (price !== undefined && (isNaN(price) || Number(price) <= 0)) {
    return res.status(400).json({ error: "Price must be a positive number." });
  }

  const validStatuses = ['vacant', 'occupied', 'rented', 'maintenance'];
  if (status && !validStatuses.includes(status)) {
      return res.status(400).json({ error: "Invalid status." });
  }

  db.run(
    `UPDATE properties
        SET title       = COALESCE(?, title),
            description = COALESCE(?, description),
            price       = COALESCE(?, price),
            location    = COALESCE(?, location),
            city        = COALESCE(?, city),
            bedrooms    = COALESCE(?, bedrooms),
            imageUrl    = COALESCE(?, imageUrl),
            remarks     = COALESCE(?, remarks),
            status      = COALESCE(?, status)
      WHERE id = ? AND brokerId = ?`,
    [
      title || null,
      description || null,
      price !== undefined ? Number(price) : null,
      location || null,
      city || null,
      bedrooms !== undefined ? Number(bedrooms) : null,
      imageUrl !== undefined ? (imageUrl || null) : null,
      remarks !== undefined ? (remarks || null) : null,
      status || null,
      req.params.id,
      req.session.userId,
    ],
    function (err) {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      if (this.changes === 0) return res.status(404).json({ error: "Property not found or unauthorized." });
      res.json({ message: "Property updated successfully." });
    }
  );
});

// DELETE /api/properties/:id - Delete a property (broker only)
app.delete("/api/properties/:id", requireAuth, (req, res) => {
  if (req.userRole !== 'broker') return res.status(403).json({ error: "Access denied." });
  
  db.run(
      `DELETE FROM properties WHERE id = ? AND brokerId = ?`,
      [req.params.id, req.session.userId],
      function (err) {
          if (err) return res.status(500).json({ error: dbErrorMessage(err) });
          if (this.changes === 0) return res.status(404).json({ error: "Property not found or unauthorized." });
          res.json({ message: "Property deleted." });
      }
  );
});

// =============================================================================
// START SERVER
// =============================================================================
// POST /api/ai/draft
app.post("/api/ai/draft", (req, res) => {
  const { input } = req.body;
  if (!input) return res.status(400).json({ error: "Input is required." });

  const inputLower = input.toLowerCase();
  let category = "General";
  let priority = "Medium";
  let formalText = input;

  // High-fidelity keyword-based simulation
  if (inputLower.includes("pothole") || inputLower.includes("road") || inputLower.includes("street") || inputLower.includes("divider")) {
    category = "Roads";
    priority = inputLower.includes("huge") || inputLower.includes("accident") || inputLower.includes("deep") ? "Critical" : "High";
    formalText = `Infrastructure concern: ${input}. This road-related issue requires immediate attention to ensure commuter safety and prevent further deterioration of municipal assets.`;
  } else if (inputLower.includes("light") || inputLower.includes("electricity") || inputLower.includes("dark") || inputLower.includes("power")) {
     category = "Electricity";
     priority = (inputLower.includes("spark") || inputLower.includes("pole")) ? "High" : "Medium";
     formalText = `Utility failure (Public Lighting): ${input}. Lack of illumination or faulty electrical equipment in this area poses a safety risk to residents during night hours.`;
  } else if (inputLower.includes("garbage") || inputLower.includes("waste") || inputLower.includes("smell") || inputLower.includes("trash")) {
     category = "Sanitation";
     priority = "High";
     formalText = `Sanitation/Waste management issue: ${input}. The accumulation of waste or neglect in sanitation services is creating an unhygienic environment and potential health hazards.`;
  } else if (inputLower.includes("water") || inputLower.includes("leak") || inputLower.includes("pipe") || inputLower.includes("drain")) {
     category = "Water Supply";
     priority = "High";
     formalText = `Municipal utility failure (Water/Sewage): ${input}. A potential pipe burst or drainage blockage has been identified, requiring urgent intervention to prevent resource loss and localized flooding.`;
  }

  if (inputLower.includes("emergency") || inputLower.includes("dangerous") || inputLower.includes("injury") || inputLower.includes("blocked")) {
    priority = "Critical";
  }

  res.json({
    description: formalText,
    category: category,
    priority: priority
  });
});

// GET /api/reports/public - Map-friendly public reports
app.get("/api/reports/public", (req, res) => {
  db.all(
    `SELECT id, issueType, latitude, longitude, status, date AS createdAt FROM reports WHERE latitude IS NOT NULL AND latitude != '' AND visibility = 'public' ORDER BY date DESC LIMIT 200`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: dbErrorMessage(err) });
      res.json(rows);
    }
  );
});

// JSON 404 for API/health (avoid plain "Not Found" HTML for diagnostic URLs)
app.use((req, res, next) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/health")) {
    return res.status(404).json({
      error: "not found",
      path: req.path,
      hint: "Try /api/health/email or open /status.html in your browser.",
    });
  }
  next();
});

// Global Error Handler to catch any unhandled express errors instead of crashing
app.use((err, req, res, next) => {
  console.error("Unhandled Server Error:", err);
  if (!res.headersSent) {
    res.status(500).json({ error: "An unexpected error occurred on the server.", message: err.message });
  }
});

// Process-level crash prevention to keep server alive
process.on('uncaughtException', (err) => {
  console.error("CRITICAL: Uncaught Exception:", err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error("CRITICAL: Unhandled Rejection at:", promise, "reason:", reason);
});

logStartupEnvStatus();

// Export the app for Vercel serverless environment
module.exports = app;

// Only start the listening server if not running as a Vercel serverless function
if (!process.env.VERCEL) {
  Promise.all([db.initPromise, initTransporter()])
    .then(() => {
      app.listen(PORT, "0.0.0.0", () => {
        const url = process.env.APP_URL || (process.env.KOYEB_PUBLIC_DOMAIN ? `https://${process.env.KOYEB_PUBLIC_DOMAIN}` : `http://localhost:${PORT}`);
        console.log(`🚀 FixMyStreet server running at ${url}`);
        console.log(`   Health: ${url}/health`);
        console.log(`   Email:  ${url}/api/health/email`);
        console.log(`   Status: ${url}/status.html`);
        if (emailVerifyError) {
          console.warn("⚠️  Server is up but email is NOT working — fix EMAIL_PASS (Gmail App Password).");
        }
      });
    })
    .catch((err) => {
      console.error("CRITICAL: Startup failed:", err.message || err);
      process.exit(1);
    });
}
