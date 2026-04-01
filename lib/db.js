const { Pool } = require('pg');
const { DATABASE_URL } = require('./config');

const pool = new Pool({ connectionString: DATABASE_URL });

async function query(text, params = []) {
  return pool.query(text, params);
}

async function healthcheck() {
  await query('SELECT 1');
}

module.exports = { pool, query, healthcheck };
