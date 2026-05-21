const { pool } = require('../database');

pool.query('DROP TABLE IF EXISTS status_history, comments, properties, reports, otps, users CASCADE')
  .then(() => {
    console.log('✅ All tables dropped successfully!');
    pool.end();
  })
  .catch(err => {
    console.error('❌ Failed to drop tables:', err.message);
    pool.end();
  });
