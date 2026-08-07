const express = require('express');
const router = express.Router();
const pool = require('../db/pool.cjs');
const { authenticate } = require('../middleware/auth.cjs');

// GET /api/support/tickets
router.get('/tickets', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, subject, status, priority, created_at, updated_at
       FROM support_tickets WHERE user_id = $1 ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json({ tickets: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/support/tickets
router.post('/tickets', authenticate, async (req, res) => {
  const { subject, message } = req.body;
  if (!subject || !message) {
    return res.status(400).json({ error: 'Subject and message are required.' });
  }
  try {
    const ticket = await pool.query(
      `INSERT INTO support_tickets (user_id, subject) VALUES ($1, $2) RETURNING *`,
      [req.user.id, subject]
    );
    await pool.query(
      `INSERT INTO support_messages (ticket_id, user_id, message) VALUES ($1, $2, $3)`,
      [ticket.rows[0].id, req.user.id, message]
    );
    res.status(201).json({ ticket: ticket.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/support/tickets/:id
router.get('/tickets/:id', authenticate, async (req, res) => {
  try {
    const ticket = await pool.query(
      `SELECT * FROM support_tickets WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (ticket.rows.length === 0) return res.status(404).json({ error: 'Ticket not found.' });
    const messages = await pool.query(
      `SELECT m.*, u.first_name, u.last_name
       FROM support_messages m LEFT JOIN users u ON m.user_id = u.id
       WHERE m.ticket_id = $1 ORDER BY m.created_at ASC`,
      [req.params.id]
    );
    res.json({ ticket: ticket.rows[0], messages: messages.rows });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/support/tickets/:id/messages
router.post('/tickets/:id/messages', authenticate, async (req, res) => {
  const { message } = req.body;
  if (!message) return res.status(400).json({ error: 'Message is required.' });
  try {
    const ticket = await pool.query(
      `SELECT id FROM support_tickets WHERE id = $1 AND user_id = $2`,
      [req.params.id, req.user.id]
    );
    if (ticket.rows.length === 0) return res.status(404).json({ error: 'Ticket not found.' });
    const result = await pool.query(
      `INSERT INTO support_messages (ticket_id, user_id, message) VALUES ($1, $2, $3) RETURNING *`,
      [req.params.id, req.user.id, message]
    );
    await pool.query(
      `UPDATE support_tickets SET status = 'open', updated_at = NOW() WHERE id = $1`,
      [req.params.id]
    );
    res.status(201).json({ message: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

module.exports = router;
