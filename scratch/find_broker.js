const db = require('../database.js');
db.get("SELECT email, password FROM users WHERE role = 'broker' LIMIT 1", (err, row) => {
    if (err) console.error(err);
    if (row) console.log(`Broker Found: ${row.email} | ${row.password}`);
    else console.log("No broker found.");
    process.exit();
});
