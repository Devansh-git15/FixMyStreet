/**
 * createAdmin.js — Run this ONCE to create an admin account.
 * Usage: node createAdmin.js
 */

require('./loadEnv').loadEnvironment();
const db     = require('./database');
const bcrypt = require('bcrypt');

const ADMIN_NAME     = 'Admin';
const ADMIN_EMAIL    = 'admin@fixmystreet.com';
const ADMIN_PASSWORD = 'admin123';

setTimeout(() => {
    db.get('SELECT id, role FROM users WHERE email = ?', [ADMIN_EMAIL], (err, existing) => {
        if (err) { console.error('DB error:', err.message); process.exit(1); }

        if (existing) {
            // Already exists — just promote to admin and verify
            db.run('UPDATE users SET role = ?, isVerified = 1 WHERE email = ?', ['admin', ADMIN_EMAIL], (err) => {
                if (err) { console.error('Update failed:', err.message); process.exit(1); }
                console.log('');
                console.log('✅ User promoted to admin!');
                console.log('   Email    :', ADMIN_EMAIL);
                console.log('   Password : (unchanged — use your existing password)');
                console.log('');
                console.log('👉 Login at: http://localhost:3000/login.html');
                process.exit(0);
            });
        } else {
            // Create fresh admin account
            bcrypt.hash(ADMIN_PASSWORD, 10, (err, hash) => {
                if (err) { console.error('Hash error:', err.message); process.exit(1); }

                db.run(
                    `INSERT INTO users (fullName, email, password, role, city, isVerified)
                     VALUES (?, ?, ?, 'admin', 'Chandigarh', 1)`,
                    [ADMIN_NAME, ADMIN_EMAIL, hash],
                    function (err) {
                        if (err) { console.error('Insert failed:', err.message); process.exit(1); }
                        console.log('');
                        console.log('✅ Admin account created!');
                        console.log('╔══════════════════════════════════════╗');
                        console.log('║  Email    : admin@fixmystreet.com    ║');
                        console.log('║  Password : admin123                 ║');
                        console.log('╚══════════════════════════════════════╝');
                        console.log('');
                        console.log('👉 Login at: http://localhost:3000/login.html');
                        console.log('   You will be redirected to the Admin Portal.');
                        process.exit(0);
                    }
                );
            });
        }
    });
}, 1500); // wait for DB to initialize
