const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const pool = require('../db/pool.cjs');
const { authenticate } = require('../middleware/auth.cjs');
const notification = require('../services/notification.cjs');
const { calculateQuote } = require('./pricing.cjs');

// GET /api/shipments/live-feed — recent shipment updates for homepage
router.get('/live-feed', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT s.tracking_number, s.status, s.updated_at,
        CASE WHEN POSITION(' ' IN s.sender_name) > 0
             THEN LEFT(s.sender_name, POSITION(' ' IN s.sender_name) - 1)
             ELSE s.sender_name END AS customer_name,
        pa.state AS origin,
        da.state AS destination
      FROM shipments s
      LEFT JOIN addresses pa ON s.pickup_address_id = pa.id
      LEFT JOIN addresses da ON s.dropoff_address_id = da.id
      WHERE s.status IN ('booked','picked','transit','delivered')
      ORDER BY s.updated_at DESC
      LIMIT 20`
    );
    res.json({ shipments: result.rows });
  } catch (err) {
    console.error('Live feed error:', err);
    res.json({ shipments: [] });
  }
});

// GET /api/shipments/:trackingNumber — public tracking
router.get('/:trackingNumber', async (req, res) => {
  const { trackingNumber } = req.params;
  try {
    const result = await pool.query(
      `SELECT s.id, s.tracking_number, s.status, s.service_type, s.weight_kg, s.updated_at,
        pa.street_address AS pickup_address, pa.state AS pickup_state, pa.lga AS pickup_lga,
        da.street_address AS dropoff_address, da.state AS dropoff_state, da.lga AS dropoff_lga
      FROM shipments s
      LEFT JOIN addresses pa ON s.pickup_address_id = pa.id
      LEFT JOIN addresses da ON s.dropoff_address_id = da.id
      WHERE s.tracking_number = $1`,
      [trackingNumber]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Shipment not found.' });
    }
    const shipment = result.rows[0];

    const history = await pool.query(
      'SELECT status, location, note, created_at FROM shipment_status_history WHERE shipment_id = $1 ORDER BY created_at ASC',
      [shipment.id]
    );

    res.json({
      trackingNumber: shipment.tracking_number,
      status: shipment.status,
      serviceType: shipment.service_type,
      origin: `${shipment.pickup_address}, ${shipment.pickup_lga}, ${shipment.pickup_state}`,
      destination: `${shipment.dropoff_address}, ${shipment.dropoff_lga}, ${shipment.dropoff_state}`,
      weight: `${shipment.weight_kg} kg`,
      timeline: history.rows.map(h => ({
        status: h.status,
        label: h.status.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase()),
        timestamp: h.created_at,
        location: h.location,
        note: h.note
      })),
      updatedAt: shipment.updated_at
    });
  } catch (err) {
    console.error('Tracking error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/shipments — user's shipments (authenticated)
router.get('/', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, tracking_number, service_type, status, weight_kg, estimated_cost, created_at
       FROM shipments WHERE user_id = $1 ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json({ shipments: result.rows });
  } catch (err) {
    console.error('List shipments error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/shipments — create new shipment
router.post('/', authenticate, async (req, res) => {
  const {
    serviceType, urgency, weightKg, packageType, description,
    pickupAddressId, dropoffAddressId,
    pickupAddress, pickupState, pickupLga,
    dropoffAddress, dropoffState, dropoffLga,
    senderName, senderPhone,
    recipientName, recipientPhone, recipientEmail,
    codAmount, insuranceValue
  } = req.body;

  try {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      let pAddrId = pickupAddressId;
      let dAddrId = dropoffAddressId;

      if (!pAddrId && pickupAddress) {
        const pa = await client.query(
          `INSERT INTO addresses (user_id, street_address, state, lga, is_default, created_at)
           VALUES ($1, $2, $3, $4, TRUE, NOW()) RETURNING id`,
          [req.user.id, pickupAddress, pickupState, pickupLga]
        );
        pAddrId = pa.rows[0].id;
      }

      if (!dAddrId && dropoffAddress) {
        const da = await client.query(
          `INSERT INTO addresses (user_id, street_address, state, lga, is_default, created_at)
           VALUES ($1, $2, $3, $4, TRUE, NOW()) RETURNING id`,
          [req.user.id, dropoffAddress, dropoffState, dropoffLga]
        );
        dAddrId = da.rows[0].id;
      }

      const tn = 'SR-' + new Date().getFullYear() + '-' +
        crypto.randomBytes(3).toString('hex').toUpperCase();

      const estimatedCost = calculateQuote({
        service: serviceType,
        urgency,
        weight: weightKg,
        packageType
      });

      const result = await client.query(
        `INSERT INTO shipments
          (tracking_number, user_id, service_type, urgency, weight_kg, package_type, description,
           pickup_address_id, dropoff_address_id,
           sender_name, sender_phone, recipient_name, recipient_phone, recipient_email,
           cod_amount, insurance_value, status, estimated_cost)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'booked',$17)
         RETURNING *`,
        [tn, req.user.id, serviceType, urgency, weightKg, packageType, description,
         pAddrId, dAddrId,
         senderName, senderPhone, recipientName, recipientPhone, recipientEmail,
         codAmount || 0, insuranceValue || 0, estimatedCost]
      );

      await client.query(
        `INSERT INTO shipment_status_history (shipment_id, status, note) VALUES ($1, 'booked', 'Shipment created')`,
        [result.rows[0].id]
      );

      await client.query('COMMIT');

      notification.notifyShipmentStatus(senderPhone, tn, 'booked');

      res.status(201).json({ shipment: result.rows[0] });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('Create shipment error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

module.exports = router;
