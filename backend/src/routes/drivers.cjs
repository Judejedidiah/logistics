const express = require('express');
const router = express.Router();
const pool = require('../db/pool.cjs');
const { authenticate, authorize } = require('../middleware/auth.cjs');

// All driver endpoints require auth + driver role
router.use(authenticate, authorize('driver', 'admin', 'ops'));

// PATCH /api/drivers/location — update own GPS location
router.patch('/location', async (req, res) => {
  const { lat, lng } = req.body;
  if (lat == null || lng == null) {
    return res.status(400).json({ error: 'lat and lng are required.' });
  }
  try {
    const result = await pool.query(
      `UPDATE drivers SET current_lat = $1, current_lng = $2, location_updated_at = NOW()
       WHERE user_id = $3`,
      [lat, lng, req.user.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Driver profile not found.' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Driver location update error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/drivers/location — get own location
router.get('/location', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT current_lat, current_lng, location_updated_at
       FROM drivers WHERE user_id = $1`,
      [req.user.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Driver profile not found.' });
    }
    res.json({ location: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/drivers/shipments — driver's assigned shipments
router.get('/shipments', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, tracking_number, service_type, status, urgency, weight_kg,
              sender_name, sender_phone, recipient_name, recipient_phone,
              pickup_address_id, dropoff_address_id, created_at
       FROM shipments WHERE driver_id = $1 ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json({ shipments: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

module.exports = router;