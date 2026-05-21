const db = require('../database');
const { pool } = require('../database');

db.get("SELECT * FROM users LIMIT 1", [], (err, row) => {
  console.log("Error:", err);
  console.log("Row:", row);
  pool.end();
});
