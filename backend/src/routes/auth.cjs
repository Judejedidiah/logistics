const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const pool = require('../db/pool.cjs');

const crypto = require('crypto');
const { authenticate } = require('../middleware/auth.cjs');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  console.error('FATAL: JWT_SECRET environment variable must be set');
  process.exit(1);
}
const JWT_EXPIRY = '7d';

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const googleClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

function signToken(user) {
  return jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: JWT_EXPIRY });
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    role: user.role
  };
}

// POST /api/auth/signup
router.post('/signup', async (req, res) => {
  const { email, password, firstName, lastName, phone } = req.body;
  if (!email || !password || !firstName || !lastName) {
    return res.status(400).json({ error: 'Email, password, first name, and last name are required.' });
  }
  try {
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      `INSERT INTO users (email, password_hash, first_name, last_name, phone)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, email, first_name, last_name, role, created_at`,
      [email, hash, firstName, lastName, phone || null]
    );
    const user = result.rows[0];
    const token = signToken(user);
    res.status(201).json({ token, user: publicUser(user) });
  } catch (err) {
    console.error('Signup error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }
  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const user = result.rows[0];
    if (!user.password_hash) {
      return res.status(401).json({ error: 'This account uses Google sign-in. Please sign in with Google.' });
    }
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    const token = signToken(user);
    res.json({ token, user: publicUser(user) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email is required.' });
  try {
    const user = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (user.rows.length > 0) {
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 3600000);
      await pool.query(
        'INSERT INTO password_reset_tokens (user_id, token, expires_at) VALUES ($1, $2, $3)',
        [user.rows[0].id, token, expiresAt]
      );
      // In production: send email with reset link
    }
    res.json({ success: true, message: 'If the email exists, a reset link has been sent.' });
  } catch (err) {
    console.error('Password reset error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/auth/me
// Returns the current authenticated user, verified against the database.
// Used by role-gated pages (e.g. the Okehie portal) to confirm the session
// and role before rendering any data.
router.get('/me', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, email, first_name, last_name, role FROM users WHERE id = $1',
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Account not found.' });
    }
    res.json({ user: publicUser(result.rows[0]) });
  } catch (err) {
    console.error('Get current user error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/auth/google/config
// Exposes the Google Client ID to the frontend so the Sign in with Google
// button can be rendered. Returns 404 when Google sign-in is not configured.
router.get('/google/config', (req, res) => {
  if (!GOOGLE_CLIENT_ID) {
    return res.status(404).json({ error: 'Google sign-in is not configured.' });
  }
  res.json({ clientId: GOOGLE_CLIENT_ID });
});

// POST /api/auth/google
// Verifies an ID token issued by Google Identity Services, then finds or
// creates the matching user and returns an app JWT.
router.post('/google', async (req, res) => {
  const { credential } = req.body;
  if (!credential) {
    return res.status(400).json({ error: 'Google credential is required.' });
  }
  if (!googleClient) {
    return res.status(503).json({ error: 'Google sign-in is not configured.' });
  }
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: credential,
      audience: GOOGLE_CLIENT_ID
    });
    const payload = ticket.getPayload();
    if (!payload || !payload.email || !payload.email_verified) {
      return res.status(401).json({ error: 'Invalid Google credential.' });
    }

    const email = payload.email;
    const googleId = payload.sub;
    const firstName = payload.given_name || 'Google';
    const lastName = payload.family_name || 'User';

    const existing = await pool.query(
      'SELECT * FROM users WHERE google_id = $1 OR email = $2 ORDER BY google_id = $1 DESC LIMIT 1',
      [googleId, email]
    );

    let user;
    if (existing.rows.length > 0) {
      user = existing.rows[0];
      if (user.google_id !== googleId) {
        const updated = await pool.query(
          'UPDATE users SET google_id = $1, email_verified = TRUE WHERE id = $2 RETURNING *',
          [googleId, user.id]
        );
        user = updated.rows[0];
      }
    } else {
      const created = await pool.query(
        `INSERT INTO users (email, google_id, first_name, last_name, email_verified)
         VALUES ($1, $2, $3, $4, TRUE) RETURNING *`,
        [email, googleId, firstName, lastName]
      );
      user = created.rows[0];
    }

    const token = signToken(user);
    res.json({ token, user: publicUser(user) });
  } catch (err) {
    console.error('Google sign-in error:', err);
    res.status(401).json({ error: 'Could not verify Google credential.' });
  }
});

module.exports = router;
