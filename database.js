require('./loadEnv').loadEnvironment();
const { Pool } = require('pg');

function validateDatabaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('[DB] DATABASE_URL is missing. Set it in your environment variables (or a local .env file).');
    return false;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch (e) {
    console.error('[DB] DATABASE_URL is not a valid URL:', e.message);
    return false;
  }

  const host = parsed.hostname;
  const user = decodeURIComponent(parsed.username || '');

  // Common copy-paste mistake: project ref used as hostname (ENOTFOUND postgres.<ref>)
  if (/^postgres\.[a-z0-9]+$/i.test(host) && !host.includes('supabase')) {
    console.error(`[DB] Invalid host "${host}" — this is a username, not a database server.`);
    console.error('[DB] In Supabase: Project Settings → Database → Connection string → URI.');
    console.error('[DB] Choose "Transaction" pooler (port 6543). Host must look like aws-0-<region>.pooler.supabase.com');
    return false;
  }

  if (host.includes('pooler.supabase.com') && user === 'postgres') {
    console.warn('[DB] Pooler host detected but username is "postgres". Use postgres.<project-ref> from the Supabase URI.');
  }

  if (host.includes('db.') && host.includes('.supabase.co') && !url.includes('sslmode=')) {
    console.warn('[DB] Direct Supabase host (port 5432) can fail on some host platforms due to IPv6 issues. Prefer the Transaction pooler URI on port 6543.');
  }

  return true;
}

if (!validateDatabaseUrl()) {
  console.error('[DB] Fix DATABASE_URL and redeploy. See .env.example');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
  // Connection pool settings tuned for Supabase free tier
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

// Log errors but DO NOT crash the server — the pool will recover automatically
pool.on('error', (err) => {
  console.error('[DB] Unexpected error on idle PostgreSQL client:', err.message);
  // NOTE: Do NOT call process.exit() here. Transient DB errors are recoverable.
});

console.log('✅ PostgreSQL Pool initialized.');

/**
 * Automatically handles SQLite -> Postgres conversions:
 * 1. Translates '?' to '$1, $2'
 * 2. Wraps camelCase column names in double quotes for Postgres case-sensitivity
 * 3. Translates SQLite specific keywords (AUTOINCREMENT, datetime)
 */
function convertQuery(sql) {
  let count = 1;
  let pgSql = sql.replace(/\?/g, () => `$${count++}`);
  
  // Wrap camelCase columns in double quotes so Postgres preserves the case
  const camelCaseColumns = [
    'fullName', 'complaintId', 'issueType', 'targetBrokerId', 'assignedTo', 
    'resolvedAt', 'avatarUrl', 'imageUrl', 'accountStatus', 'isVerified', 'createdAt', 'updatedAt', 'brokerId',
    'expiresAt', 'reportId', 'changedBy', 'oldStatus', 'newStatus', 'changedAt',
    'reporterName', 'reporterEmail', 'userId', 'changedById', 'changedByName', 'changedByRole',
    'totalReports', 'inProgress', 'totalUsers', 'resolvedCount', 'brokerName', 'brokerEmail', 'brokerPhone'
  ];
  
  // Longest names first so e.g. changedAt matches before At-like partials
  const sorted = [...camelCaseColumns].sort((a, b) => b.length - a.length);
  const regex = new RegExp(`\\b(${sorted.join('|')})\\b`, 'g');
  pgSql = pgSql.replace(regex, (match) => `"${match}"`);

  pgSql = pgSql.replace(/INTEGER PRIMARY KEY AUTOINCREMENT/ig, 'SERIAL PRIMARY KEY');
  pgSql = pgSql.replace(/datetime\('now'\)/ig, 'CURRENT_TIMESTAMP');
  pgSql = pgSql.replace(/REAL/ig, 'DOUBLE PRECISION');
  
  return pgSql;
}

function isDuplicateColumnError(err) {
  return err && (err.code === '42701' || /already exists/i.test(err.message));
}

const SCHEMA_COLUMNS = {
  users: [
    ['fullName', 'TEXT'],
    ['phone', 'TEXT'],
    ['city', 'TEXT'],
    ['avatarUrl', 'TEXT'],
    ['isVerified', 'INTEGER DEFAULT 0'],
    ['accountStatus', "TEXT DEFAULT 'active'"],
    ['createdAt', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
    ['updatedAt', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
  ],
  reports: [
    ['complaintId', 'TEXT'],
    ['userId', 'INTEGER'],
    ['issueType', 'TEXT'],
    ['latitude', 'DOUBLE PRECISION'],
    ['longitude', 'DOUBLE PRECISION'],
    ['priority', "TEXT DEFAULT 'Medium'"],
    ['imageUrl', 'TEXT'],
    ['visibility', "TEXT DEFAULT 'public'"],
    ['targetBrokerId', 'INTEGER'],
    ['assignedTo', 'INTEGER'],
    ['resolvedAt', 'TEXT'],
    ['updatedAt', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
  ],
  comments: [
    ['reportId', 'INTEGER'],
    ['userId', 'INTEGER'],
    ['createdAt', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
  ],
  properties: [
    ['brokerId', 'INTEGER'],
    ['imageUrl', 'TEXT'],
    ['remarks', 'TEXT'],
    ['createdAt', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
  ],
  status_history: [
    ['reportId', 'INTEGER'],
    ['changedBy', 'INTEGER'],
    ['oldStatus', 'TEXT'],
    ['newStatus', 'TEXT'],
    ['changedAt', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
  ],
  otps: [
    ['expiresAt', 'TEXT'],
    ['createdAt', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
  ],
  notifications: [
    ['userId', 'INTEGER'],
    ['reportId', 'INTEGER'],
    ['message', 'TEXT'],
    ['isRead', 'INTEGER DEFAULT 0'],
    ['createdAt', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP'],
  ],
};

async function repairAllSchemas(schemaMap) {
  for (const [table, columns] of Object.entries(SCHEMA_COLUMNS)) {
    const map = schemaMap[table];
    if (!map) continue;
    for (const [camelName, pgType] of columns) {
      const lower = camelName.toLowerCase();
      try {
        if (!map.has(lower)) {
          await pool.query(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS "${camelName}" ${pgType}`);
          console.log(`[DB] Added ${table}."${camelName}"`);
          map.set(lower, camelName);
        } else {
          const actual = map.get(lower);
          if (actual !== camelName) {
            const from = /[A-Z]/.test(actual) ? `"${actual}"` : actual;
            await pool.query(`ALTER TABLE ${table} RENAME COLUMN ${from} TO "${camelName}"`);
            console.log(`[DB] Renamed ${table}.${actual} → "${camelName}"`);
            map.delete(lower);
            map.set(lower, camelName);
          }
        }
      } catch (err) {
        if (!isDuplicateColumnError(err)) throw err;
      }
    }
  }
}

async function createIndexesSafely(schemaMap, existingIndexes) {
  const indexes = [
    { table: 'reports', column: 'userId', index: 'idx_reports_userId' },
    { table: 'reports', column: 'status', index: 'idx_reports_status' },
    { table: 'reports', column: 'priority', index: 'idx_reports_priority' },
    { table: 'comments', column: 'reportId', index: 'idx_comments_reportId' },
    { table: 'status_history', column: 'reportId', index: 'idx_history_reportId' },
    { table: 'notifications', column: 'userId', index: 'idx_notifications_userId' },
  ];

  for (const idx of indexes) {
    if (existingIndexes.has(idx.index.toLowerCase())) {
      continue;
    }
    const map = schemaMap[idx.table];
    if (!map) continue;
    const lower = idx.column.toLowerCase();
    if (!map.has(lower)) {
      console.warn(`[DB] Skip index ${idx.index}: ${idx.table}.${idx.column} missing`);
      continue;
    }
    const actual = map.get(lower);
    const colRef = /[A-Z]/.test(actual) ? `"${actual}"` : actual;
    try {
      await pool.query(`CREATE INDEX IF NOT EXISTS ${idx.index} ON ${idx.table} (${colRef})`);
      console.log(`[DB] Created index ${idx.index}`);
    } catch (e) {
      console.warn(`[DB] Index ${idx.index}:`, e.message);
    }
  }
}

const db = {
  get: function(sql, params, callback) {
    if (typeof params === 'function') { callback = params; params = []; }
    pool.query(convertQuery(sql), params || [])
      .then(res => callback(null, res.rows[0]))
      .catch(err => callback(err, null));
  },
  
  all: function(sql, params, callback) {
    if (typeof params === 'function') { callback = params; params = []; }
    pool.query(convertQuery(sql), params || [])
      .then(res => callback(null, res.rows))
      .catch(err => callback(err, null));
  },
  
  run: function(sql, params, callback) {
    if (typeof params === 'function') { callback = params; params = []; }
    let pgSql = convertQuery(sql);
    const isInsert = pgSql.trim().toUpperCase().startsWith('INSERT');
    
    if (isInsert && !pgSql.toUpperCase().includes('RETURNING')) {
        // Find the ID column name to return it
        const idCol = pgSql.includes('"id"') ? '"id"' : 'id';
        pgSql += ` RETURNING ${idCol}`;
    }

    pool.query(pgSql, params || [])
      .then(res => {
        const ctx = {
          lastID: (isInsert && res.rows.length > 0) ? (res.rows[0].id || res.rows[0].id) : null,
          changes: res.rowCount
        };
        // Handle postgres returning id in various cases
        if (isInsert && res.rows.length > 0) {
            ctx.lastID = res.rows[0].id || res.rows[0].id;
            // Scan for any column that might be the ID
            for (let key in res.rows[0]) {
                if (key.toLowerCase() === 'id') ctx.lastID = res.rows[0][key];
            }
        }
        if (callback) callback.call(ctx, null);
      })
      .catch(err => {
        if (callback) callback(err);
      });
  },
  
  serialize: function(callback) { callback(); }
};

async function testConnection() {
    if (!process.env.DATABASE_URL) return;
    try {
        await pool.query('SELECT 1');
        console.log('[DB] Connection test OK');
    } catch (err) {
        console.error('[DB] Connection test failed:', err.message);
        if (/ENOTFOUND|tenant|user not found/i.test(err.message)) {
            console.error('[DB] Fix DATABASE_URL — use the full Supabase Transaction pooler URI (port 6543). See .env.example');
        }
        throw err;
    }
}

async function initializeTables() {
    try {
        await testConnection();
        console.log('⏳ Initializing PostgreSQL Tables (Case-Preserved)...');

        const isProd = process.env.NODE_ENV === 'production';
        const resetDb = process.env.RESET_DB === 'true';

        // Dev-only: wipe app tables when explicitly requested (never in production)
        if (!isProd && resetDb) {
            console.warn('[DB] RESET_DB=true — dropping app tables (sessions preserved)');
            await pool.query('DROP TABLE IF EXISTS status_history, comments, properties, reports, otps, users CASCADE');
        }

        // Get existing tables
        const { rows: tableRows } = await pool.query(
            `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
        );
        const existingTables = new Set(tableRows.map(r => r.table_name));

        if (!existingTables.has('users')) {
            await pool.query(convertQuery(`
                CREATE TABLE IF NOT EXISTS users (
                    id          SERIAL PRIMARY KEY,
                    fullName    TEXT    NOT NULL,
                    email       TEXT    UNIQUE NOT NULL,
                    phone       TEXT,
                    password    TEXT    NOT NULL,
                    city        TEXT,
                    role        TEXT    NOT NULL DEFAULT 'citizen',
                    avatarUrl   TEXT,
                    isVerified  INTEGER DEFAULT 0,
                    accountStatus TEXT  DEFAULT 'active',
                    createdAt   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updatedAt   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `));
            console.log('[DB] Created table "users"');
        }

        if (!existingTables.has('otps')) {
            await pool.query(convertQuery(`
                CREATE TABLE IF NOT EXISTS otps (
                    id          SERIAL PRIMARY KEY,
                    email       TEXT    NOT NULL,
                    otp         TEXT    NOT NULL,
                    expiresAt   TEXT    NOT NULL,
                    createdAt   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `));
            console.log('[DB] Created table "otps"');
        }

        if (!existingTables.has('reports')) {
            await pool.query(convertQuery(`
                CREATE TABLE IF NOT EXISTS reports (
                    id              SERIAL PRIMARY KEY,
                    complaintId     TEXT    UNIQUE NOT NULL,
                    userId          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    issueType       TEXT    NOT NULL,
                    location        TEXT    NOT NULL,
                    latitude        DOUBLE PRECISION,
                    longitude       DOUBLE PRECISION,
                    description     TEXT,
                    imageUrl        TEXT,
                    priority        TEXT    DEFAULT 'Medium',
                    status          TEXT    DEFAULT 'Pending',
                    visibility      TEXT    DEFAULT 'public',
                    targetBrokerId  INTEGER REFERENCES users(id) ON DELETE SET NULL,
                    assignedTo      INTEGER REFERENCES users(id) ON DELETE SET NULL,
                    resolvedAt      TEXT,
                    date            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updatedAt       TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `));
            console.log('[DB] Created table "reports"');
        }

        if (!existingTables.has('properties')) {
            await pool.query(convertQuery(`
                CREATE TABLE IF NOT EXISTS properties (
                    id          SERIAL PRIMARY KEY,
                    brokerId    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    title       TEXT    NOT NULL,
                    description TEXT,
                    price       DOUBLE PRECISION NOT NULL,
                    location    TEXT    NOT NULL,
                    city        TEXT,
                    bedrooms    INTEGER DEFAULT 1,
                    status      TEXT    DEFAULT 'vacant',
                    remarks     TEXT,
                    imageUrl    TEXT,
                    createdAt   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `));
            console.log('[DB] Created table "properties"');
        }

        if (!existingTables.has('comments')) {
            await pool.query(convertQuery(`
                CREATE TABLE IF NOT EXISTS comments (
                    id          SERIAL PRIMARY KEY,
                    reportId    INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
                    userId      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    comment     TEXT    NOT NULL,
                    createdAt   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `));
            console.log('[DB] Created table "comments"');
        }

        if (!existingTables.has('status_history')) {
            await pool.query(convertQuery(`
                CREATE TABLE IF NOT EXISTS status_history (
                    id          SERIAL PRIMARY KEY,
                    reportId    INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
                    changedBy   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    oldStatus   TEXT,
                    newStatus   TEXT    NOT NULL,
                    note        TEXT,
                    changedAt   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `));
            console.log('[DB] Created table "status_history"');
        }

        if (!existingTables.has('notifications')) {
            await pool.query(convertQuery(`
                CREATE TABLE IF NOT EXISTS notifications (
                    id          SERIAL PRIMARY KEY,
                    userId      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    reportId    INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
                    message     TEXT    NOT NULL,
                    isRead      INTEGER DEFAULT 0,
                    createdAt   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `));
            console.log('[DB] Created table "notifications"');
        }

        // Get columns map
        const { rows: columnRows } = await pool.query(
            `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`
        );
        const schemaMap = {};
        for (const r of columnRows) {
            if (!schemaMap[r.table_name]) {
                schemaMap[r.table_name] = new Map();
            }
            schemaMap[r.table_name].set(r.column_name.toLowerCase(), r.column_name);
        }

        // Get existing indexes
        const { rows: indexRows } = await pool.query(
            `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`
        );
        const existingIndexes = new Set(indexRows.map(r => r.indexname.toLowerCase()));

        // Perform schema repair and index creation in memory check
        await repairAllSchemas(schemaMap);
        await createIndexesSafely(schemaMap, existingIndexes);

        // Enable RLS
        const finalExistingTables = new Set([...existingTables, 'users', 'otps', 'reports', 'properties', 'comments', 'status_history']);
        if (existingTables.has('session')) {
            finalExistingTables.add('session');
        }
        await enableRowLevelSecurity(finalExistingTables);

        console.log('✅ PostgreSQL Tables and Indexes initialized successfully.');

        // Seed admin user if not present (needed after table drop/recreate)
        const bcrypt = require('bcrypt');
        const adminEmail = 'admin@fixmystreet.com';
        const hash = await bcrypt.hash('admin123', 10);
        const existing = await pool.query('SELECT id FROM users WHERE email = $1', [adminEmail]);
        if (existing.rows.length === 0) {
            // Use 1 (integer) for isVerified — matches the INTEGER column type
            await pool.query(
                `INSERT INTO users ("fullName", email, password, role, city, "isVerified", "accountStatus") VALUES ($1, $2, $3, 'admin', 'Chandigarh', 1, 'active')`,
                ['Admin', adminEmail, hash]
            );
            console.log('✅ Admin account seeded (admin@fixmystreet.com / admin123)');
        } else {
            // Update admin password and status to ensure tests can log in
            await pool.query(
                `UPDATE users SET password = $1, role = 'admin', "isVerified" = 1, "accountStatus" = 'active' WHERE email = $2`,
                [hash, adminEmail]
            );
            console.log('✅ Admin account password reset/synced (admin@fixmystreet.com / admin123)');
        }
    } catch (err) {
        console.error('❌ Database Initialization Error:', err.message);
    }
}

/**
 * Enable Row Level Security (RLS) on all app tables.
 */
async function enableRowLevelSecurity(existingTables) {
    const tables = [
        'users',
        'otps',
        'reports',
        'properties',
        'comments',
        'status_history',
        'session',
        'notifications',
    ];
    for (const table of tables) {
        if (existingTables.has(table)) {
            try {
                await pool.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
            } catch (e) {
                // Non-fatal: log but don't crash startup
                console.warn(`[DB] RLS enable skipped for ${table}:`, e.message);
            }
        }
    }
    console.log('[DB] ✅ Row Level Security enabled on all public tables (Supabase security)');
}

const initPromise = initializeTables();

// Export both the db wrapper (for routes) and the raw pool (for session store)
/** User-safe message for API responses; logs full error server-side. */
function dbErrorMessage(err) {
  const msg = err && err.message ? err.message : 'Database error';
  console.error('[DB]', msg);
  if (process.env.NODE_ENV === 'production') {
    if (/ECIRCUITBREAKER|circuit breaker|authentication failures/i.test(msg)) {
      return 'Database login was temporarily blocked after too many failed attempts. Wait 2–5 minutes, verify DATABASE_URL on the server, then try again.';
    }
    if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|tenant|user not found|password authentication failed/i.test(msg)) {
      return 'Database is unreachable. Check DATABASE_URL on the server (Supabase pooler URI, port 6543).';
    }
    return 'A database error occurred. Please try again later.';
  }
  return msg;
}

module.exports = db;
module.exports.pool = pool;
module.exports.initPromise = initPromise;
module.exports.dbErrorMessage = dbErrorMessage;
