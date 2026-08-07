const express = require('express');
const router = express.Router();
const pool = require('../db/pool.cjs');
const { authenticate } = require('../middleware/auth.cjs');

router.get('/', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, email, first_name, last_name, phone, role, notification_preferences, created_at FROM users WHERE id = $1',
      [req.user.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'User not found.' });
    const u = result.rows[0];
    res.json({ user: { id: u.id, email: u.email, firstName: u.first_name, lastName: u.last_name, phone: u.phone, role: u.role, notificationPreferences: u.notification_preferences } });
  } catch (err) {
    console.error('Profile fetch error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

router.patch('/', authenticate, async (req, res) => {
  const { firstName, lastName, phone, notifications } = req.body;
  try {
    await pool.query(
      `UPDATE users SET
        first_name = COALESCE($1, first_name),
        last_name = COALESCE($2, last_name),
        phone = COALESCE($3, phone),
        notification_preferences = COALESCE($4::jsonb, notification_preferences)
      WHERE id = $5`,
      [firstName || null, lastName || null, phone || null,
       notifications ? JSON.stringify(notifications) : null, req.user.id]
    );
    res.json({ success: true });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

module.exports = router;