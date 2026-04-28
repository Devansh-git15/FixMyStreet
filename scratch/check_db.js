const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('fixmystreet.db');

db.all("SELECT id, fullName, email, role FROM users", (err, users) => {
    if (err) console.error(err);
    else {
        console.log("--- USERS ---");
        console.table(users);
    }
    
    db.all("SELECT * FROM properties", (err, props) => {
        if (err) console.error(err);
        else {
            console.log("--- PROPERTIES ---");
            console.table(props);
        }
        db.close();
    });
});
