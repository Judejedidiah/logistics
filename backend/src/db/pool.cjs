const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;

const connectionString = DATABASE_URL || null;

const pool = connectionString ? new Pool({
  connectionString,
  family: 4,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 10000,
  max: 3
}) : null;

let connected = false;
let lastError = null;
let diagnosticLogged = false;

function extractSubErrors(err) {
  if (err && typeof err === 'object' && err.constructor && err.constructor.name === 'AggregateError' && Array.isArray(err.errors)) {
    return err.errors;
  }
  return [err];
}

function diagnose(err) {
  const subErrors = extractSubErrors(err);
  const uniqueCodes = new Set();
  const uniqueMsgs = new Set();

  for (const e of subErrors) {
    if (e && e.code) uniqueCodes.add(e.code);
    if (e && e.message) uniqueMsgs.add(e.message);
  }

  const lines = [];
  lines.push('SUPABASE POSTGRES CONNECTION FAILED');

  if (uniqueCodes.has('ECONNREFUSED')) {
    lines.push('  Cause: Connection refused.');
    lines.push('  Fix:   Check that the Supabase project is active and the host is correct.');
  } else if (uniqueCodes.has('ENOTFOUND')) {
    lines.push('  Cause: The Supabase host in DATABASE_URL could not be resolved.');
    lines.push('  Fix:   Check the hostname in DATABASE_URL.');
  } else if (uniqueCodes.has('ETIMEDOUT')) {
    lines.push('  Cause: Connection timed out \u2014 firewall or wrong host/port.');
    lines.push('  Fix:   Verify the Supabase host and port, and check firewall settings.');
  } else if (uniqueCodes.has('28P01')) {
    lines.push('  Cause: Invalid username or password.');
    lines.push('  Fix:   Check the credentials in DATABASE_URL.');
  } else if (uniqueCodes.has('3D000')) {
    lines.push('  Cause: Database does not exist.');
    lines.push('  Fix:   Run: npm run db:migrate');
  } else {
    const first = subErrors[0];
    if (first) lines.push(`  Error: ${first.message || first}`);
  }

  return lines.join('\n');
}

async function connect() {
  if (!pool) {
    connected = false;
    lastError = new Error('DATABASE_URL not configured');
    if (!diagnosticLogged) {
      diagnosticLogged = true;
      console.error('DATABASE_URL environment variable is not set. Database features disabled.');
    }
    return false;
  }

  try {
    const client = await pool.connect();
    const res = await client.query('SELECT NOW()');
    client.release();
    connected = true;
    lastError = null;
    diagnosticLogged = false;
    console.log(`Supabase Postgres connected \u2014 server time: ${res.rows[0].now}`);
    return true;
  } catch (err) {
    connected = false;
    lastError = err;

    if (!diagnosticLogged) {
      diagnosticLogged = true;
      console.error(diagnose(err));
    }
    return false;
  }
}

function getStatus() {
  return {
    connected,
    error: lastError
      ? { code: lastError.code || 'UNKNOWN', message: lastError.message }
      : null
  };
}

if (pool) {
  pool.on('error', (err) => {
    connected = false;
    lastError = err;
    if (!diagnosticLogged) {
      diagnosticLogged = true;
      console.error('Unexpected pool error:', err.message);
    }
  });
}

module.exports = pool || {};
module.exports.testConnection = connect;
module.exports.getStatus = getStatus;
