const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const pool = require('../db/pool.cjs');
const { authenticate } = require('../middleware/auth.cjs');

const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;
if (!PAYSTACK_SECRET) {
  console.error('FATAL: PAYSTACK_SECRET_KEY environment variable must be set');
  process.exit(1);
}

// POST /api/payments/initialize — initialize Paystack payment
router.post('/initialize', authenticate, async (req, res) => {
  const { amount, shipmentId } = req.body;
  if (!amount || amount <= 0) {
    return res.status(400).json({ error: 'Invalid amount. Must be a positive number.' });
  }
  const userResult = await pool.query('SELECT email FROM users WHERE id = $1', [req.user.id]);
  const email = userResult.rows[0]?.email;

  if (shipmentId) {
    const shipment = await pool.query(
      'SELECT id FROM shipments WHERE id = $1 AND user_id = $2',
      [shipmentId, req.user.id]
    );
    if (shipment.rows.length === 0) {
      return res.status(403).json({ error: 'Shipment not found or does not belong to you.' });
    }
  }

  try {
    const paystackRes = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${PAYSTACK_SECRET}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email,
        amount: Math.round(amount * 100),
        currency: 'NGN',
        metadata: { user_id: req.user.id, shipment_id: shipmentId }
      })
    });
    const data = await paystackRes.json();
    if (!data.status) {
      return res.status(400).json({ error: data.message || 'Payment initialization failed.' });
    }

    // Record pending payment
    await pool.query(
      `INSERT INTO payments (user_id, shipment_id, amount, currency, payment_method, paystack_reference, status)
       VALUES ($1, $2, $3, 'NGN', 'card', $4, 'pending')`,
      [req.user.id, shipmentId, amount, data.data.reference]
    );

    res.json({ authorizationUrl: data.data.authorization_url, reference: data.data.reference });
  } catch (err) {
    console.error('Payment init error:', err);
    res.status(500).json({ error: 'Payment initialization failed.' });
  }
});

// POST /api/payments/webhook — Paystack webhook
router.post('/webhook', async (req, res) => {
  const signature = req.headers['x-paystack-signature'];
  if (!signature) {
    return res.status(401).send('Missing signature');
  }

  // req.body is a Buffer because the route is mounted behind express.raw().
  const payload = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body);
  const hash = crypto.createHmac('sha256', PAYSTACK_SECRET).update(payload).digest('hex');
  if (signature !== hash) {
    return res.status(401).send('Invalid signature');
  }

  let event;
  try {
    event = JSON.parse(payload);
  } catch (err) {
    return res.status(400).send('Invalid payload');
  }

  if (event.event !== 'charge.success') {
    return res.sendStatus(200);
  }

  const reference = event.data && event.data.reference;
  if (!reference) {
    return res.status(400).send('Missing reference');
  }

  if (!pool || typeof pool.connect !== 'function') {
    return res.status(500).send('Database unavailable');
  }

  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');

    // Guarded update: only matches an unprocessed payment, so duplicate or
    // retried webhook deliveries cannot double-credit the wallet.
    const updated = await client.query(
      `UPDATE payments
       SET status = 'success', paystack_status = 'success', updated_at = NOW()
       WHERE paystack_reference = $1 AND status = 'pending'
       RETURNING id, user_id, shipment_id, amount`,
      [reference]
    );

    if (updated.rows.length > 0) {
      const payment = updated.rows[0];
      if (!payment.shipment_id) {
        // Wallet funding
        const wallet = await client.query(
          `INSERT INTO wallets (user_id, balance) VALUES ($1, $2)
           ON CONFLICT (user_id) DO UPDATE SET balance = wallets.balance + $2, updated_at = NOW()
           RETURNING id`,
          [payment.user_id, payment.amount]
        );
        await client.query(
          `INSERT INTO wallet_transactions (wallet_id, type, amount, description, payment_id)
           VALUES ($1, 'credit', $2, 'Wallet funding', $3)`,
          [wallet.rows[0].id, payment.amount, payment.id]
        );
      } else {
        // Shipment payment — mark the shipment booked and settle any pending invoice
        await client.query(
          `UPDATE shipments SET status = 'booked', updated_at = NOW() WHERE id = $1`,
          [payment.shipment_id]
        );
        await client.query(
          `UPDATE invoices SET status = 'paid', paid_at = NOW(), updated_at = NOW()
           WHERE shipment_id = $1 AND status = 'pending'`,
          [payment.shipment_id]
        );
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    console.error('Webhook error:', err);
    return res.status(500).send('Internal server error');
  } finally {
    if (client) client.release();
  }

  res.sendStatus(200);
});

// GET /api/payments/history — user's payment history
router.get('/history', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, amount, payment_method, status, created_at
       FROM payments WHERE user_id = $1 ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json({ payments: result.rows });
  } catch (err) {
    console.error('Payment history error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

module.exports = router;
