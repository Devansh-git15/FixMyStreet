const db = require('../database');
const { pool } = require('../database');

const qReports = "SELECT COUNT(*) as cnt, status FROM reports GROUP BY status";
const qUsers   = "SELECT COUNT(*) as cnt FROM users";

db.all(qReports, [], (err, reportRows) => {
  console.log("qReports error:", err);
  console.log("qReports rows:", reportRows);
  db.get(qUsers, [], (err, userRow) => {
    console.log("qUsers error:", err);
    console.log("qUsers row:", userRow);
    pool.end();
  });
});
