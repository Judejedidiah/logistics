require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const bcrypt = require('bcrypt');
const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('FATAL: DATABASE_URL environment variable must be set in .env');
  process.exit(1);
}

const email = process.argv[2];
const password = process.argv[3];
const role = process.argv[4] || 'admin';

if (!email || !password) {
  console.error('Usage: node backend/scripts/seed-staff.cjs <email> <password> [admin|ops]');
  process.exit(1);
}

if (!['admin', 'ops'].includes(role)) {
  console.error('Role must be admin or ops.');
  process.exit(1);
}

async function seed() {
  const pool = new Pool({
    connectionString: DATABASE_URL,
    family: 4,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15000
  });

  try {
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      const hash = await bcrypt.hash(password, 12);
      await pool.query(
        'UPDATE users SET password_hash = $1, role = $2 WHERE email = $3',
        [hash, role, email]
      );
      console.log(`Updated ${email} -> role ${role}`);
    } else {
      const hash = await bcrypt.hash(password, 12);
      const [firstName, ...lastName] = email.split('@')[0].split('.');
      await pool.query(
        `INSERT INTO users (email, password_hash, first_name, last_name, role)
         VALUES ($1, $2, $3, $4, $5)`,
        [email, hash, firstName || 'Staff', lastName.join(' ') || email, role]
      );
      console.log(`Created ${email} -> role ${role}`);
    }
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

seed();