const express = require('express');
const router = express.Router();
const pool = require('../db/pool.cjs');
const { authenticate } = require('../middleware/auth.cjs');

// GET /api/wallet
router.get('/', authenticate, async (req, res) => {
  try {
    const wallet = await pool.query(
      `INSERT INTO wallets (user_id, balance) VALUES ($1, 0)
       ON CONFLICT (user_id) DO UPDATE SET balance = wallets.balance
       RETURNING *`,
      [req.user.id]
    );
    const transactions = await pool.query(
      `SELECT * FROM wallet_transactions WHERE wallet_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [wallet.rows[0].id]
    );
    res.json({ wallet: wallet.rows[0], transactions: transactions.rows });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

module.exports = router;
