const { pool } = require('../database');

async function inspect() {
  try {
    const { rows: columns } = await pool.query(
      `SELECT table_name, column_name FROM information_schema.columns 
       WHERE table_schema = 'public' 
       ORDER BY table_name, column_name`
    );
    console.log("Columns in database:");
    const tableMap = {};
    for (const c of columns) {
      if (!tableMap[c.table_name]) tableMap[c.table_name] = [];
      tableMap[c.table_name].push(c.column_name);
    }
    console.log(JSON.stringify(tableMap, null, 2));

    const { rows: indexes } = await pool.query(
      `SELECT tablename, indexname, indexdef FROM pg_indexes 
       WHERE schemaname = 'public' 
       ORDER BY tablename, indexname`
    );
    console.log("Indexes in database:");
    console.log(JSON.stringify(indexes, null, 2));
  } catch (err) {
    console.error("Error inspecting DB:", err);
  } finally {
    await pool.end();
  }
}

inspect();
