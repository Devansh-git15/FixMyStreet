const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('fixmystreet.db');
db.run("UPDATE users SET role = 'broker'", function(err) {
  if (err) console.error(err);
  else console.log("Updated", this.changes, "users to broker");
});
