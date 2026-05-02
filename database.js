require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
  // Connection pool settings tuned for Render + Supabase free tier
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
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
    'resolvedAt', 'avatarUrl', 'accountStatus', 'isVerified', 'createdAt', 'updatedAt', 'brokerId'
  ];
  
  const regex = new RegExp(`\\b(${camelCaseColumns.join('|')})\\b`, 'g');
  pgSql = pgSql.replace(regex, '"$1"');

  pgSql = pgSql.replace(/INTEGER PRIMARY KEY AUTOINCREMENT/ig, 'SERIAL PRIMARY KEY');
  pgSql = pgSql.replace(/datetime\('now'\)/ig, 'CURRENT_TIMESTAMP');
  pgSql = pgSql.replace(/REAL/ig, 'DOUBLE PRECISION');
  
  return pgSql;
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

async function initializeTables() {
    try {
        console.log('⏳ Initializing PostgreSQL Tables (Case-Preserved)...');
        
        // We MUST DROP the old tables because they were created with lowercase columns
        // This is only safe because we are in the initial setup phase.
        // If you had critical data, we would use ALTER TABLE instead.
        // await pool.query('DROP TABLE IF EXISTS status_history, comments, properties, reports, otps, users CASCADE');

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

        await pool.query(convertQuery(`
            CREATE TABLE IF NOT EXISTS otps (
                id          SERIAL PRIMARY KEY,
                email       TEXT    NOT NULL,
                otp         TEXT    NOT NULL,
                expiresAt   TEXT    NOT NULL,
                createdAt   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `));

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

        await pool.query(convertQuery(`
            CREATE TABLE IF NOT EXISTS comments (
                id          SERIAL PRIMARY KEY,
                reportId    INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
                userId      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                comment     TEXT    NOT NULL,
                createdAt   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `));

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

        await pool.query(convertQuery(`CREATE INDEX IF NOT EXISTS idx_reports_userId    ON reports(userId)`));
        await pool.query(convertQuery(`CREATE INDEX IF NOT EXISTS idx_reports_status    ON reports(status)`));
        await pool.query(convertQuery(`CREATE INDEX IF NOT EXISTS idx_reports_priority  ON reports(priority)`));
        await pool.query(convertQuery(`CREATE INDEX IF NOT EXISTS idx_comments_reportId ON comments(reportId)`));
        await pool.query(convertQuery(`CREATE INDEX IF NOT EXISTS idx_history_reportId  ON status_history(reportId)`));

        console.log('✅ PostgreSQL Tables and Indexes initialized successfully.');
        
        runMigrations();
    } catch (err) {
        console.error('❌ Database Initialization Error:', err.message);
    }
}

async function runMigrations() {
    const migrations = [
        `ALTER TABLE reports ADD COLUMN IF NOT EXISTS latitude    DOUBLE PRECISION`,
        `ALTER TABLE reports ADD COLUMN IF NOT EXISTS longitude   DOUBLE PRECISION`,
        `ALTER TABLE reports ADD COLUMN IF NOT EXISTS priority    TEXT DEFAULT 'Medium'`,
        `ALTER TABLE reports ADD COLUMN IF NOT EXISTS imageUrl    TEXT`,
        `ALTER TABLE reports ADD COLUMN IF NOT EXISTS visibility  TEXT DEFAULT 'public'`,
        `ALTER TABLE reports ADD COLUMN IF NOT EXISTS targetBrokerId INTEGER`,
        `ALTER TABLE reports ADD COLUMN IF NOT EXISTS assignedTo  INTEGER`,
        `ALTER TABLE reports ADD COLUMN IF NOT EXISTS resolvedAt  TEXT`,
        `ALTER TABLE users   ADD COLUMN IF NOT EXISTS phone       TEXT`,
        `ALTER TABLE users   ADD COLUMN IF NOT EXISTS city        TEXT`,
        `ALTER TABLE users   ADD COLUMN IF NOT EXISTS avatarUrl   TEXT`,
        `ALTER TABLE users   ADD COLUMN IF NOT EXISTS isVerified  INTEGER DEFAULT 0`,
        `ALTER TABLE users   ADD COLUMN IF NOT EXISTS accountStatus TEXT DEFAULT 'active'`,
        `ALTER TABLE users   ADD COLUMN IF NOT EXISTS createdAt   TEXT`,
        `ALTER TABLE users   ADD COLUMN IF NOT EXISTS updatedAt   TEXT`,
        `ALTER TABLE properties ADD COLUMN IF NOT EXISTS remarks    TEXT`,
    ];

    for (const sql of migrations) {
        try {
            await pool.query(convertQuery(sql));
        } catch (e) {
            // Ignore column already exists
        }
    }
}

initializeTables();

// Export both the db wrapper (for routes) and the raw pool (for session store)
module.exports = db;
module.exports.pool = pool;
