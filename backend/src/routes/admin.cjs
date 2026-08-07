const express = require('express');
const router = express.Router();
const pool = require('../db/pool.cjs');
const { authenticate, authorize } = require('../middleware/auth.cjs');
const notification = require('../services/notification.cjs');

router.use(authenticate, authorize('admin', 'ops'));

function generateInvoiceNumber() {
  const year = new Date().getFullYear();
  const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `INV-${year}-${rand}`;
}

// GET /api/admin/shipments
router.get('/shipments', async (req, res) => {
  const { status, dateFrom, dateTo, hub, page = 1, limit = 50 } = req.query;
  let query = `SELECT s.*, d.first_name AS driver_first, d.last_name AS driver_last
               FROM shipments s LEFT JOIN users d ON s.driver_id = d.id WHERE 1=1`;
  const params = [];
  let idx = 1;

  if (status) { query += ` AND s.status = $${idx++}`; params.push(status); }
  if (dateFrom) { query += ` AND s.created_at >= $${idx++}`; params.push(dateFrom); }
  if (dateTo) { query += ` AND s.created_at <= $${idx++}`; params.push(dateTo); }

  query += ' ORDER BY s.created_at DESC LIMIT $' + idx++ + ' OFFSET $' + idx;
  params.push(limit, (page - 1) * limit);

  try {
    const result = await pool.query(query, params);
    let countQuery = 'SELECT COUNT(*) FROM shipments s WHERE 1=1';
    const countParams = [];
    let cidx = 1;
    if (status) { countQuery += ` AND s.status = $${cidx++}`; countParams.push(status); }
    if (dateFrom) { countQuery += ` AND s.created_at >= $${cidx++}`; countParams.push(dateFrom); }
    if (dateTo) { countQuery += ` AND s.created_at <= $${cidx++}`; countParams.push(dateTo); }
    const count = await pool.query(countQuery, countParams);
    res.json({ shipments: result.rows, total: parseInt(count.rows[0].count), page: parseInt(page) });
  } catch (err) {
    console.error('Admin shipments error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/admin/shipments/:id/status — bulk status update
router.patch('/shipments/:id/status', async (req, res) => {
  const { status, note } = req.body;
  const validStatuses = ['booked', 'picked', 'transit', 'delivery', 'delivered', 'failed', 'cancelled'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }
  try {
    const shipment = await pool.query(
      `SELECT tracking_number, sender_phone FROM shipments WHERE id = $1`,
      [req.params.id]
    );
    if (shipment.rows.length === 0) {
      return res.status(404).json({ error: 'Shipment not found.' });
    }
    const { tracking_number, sender_phone } = shipment.rows[0];

    await pool.query(
      `UPDATE shipments SET status = $1, updated_at = NOW() WHERE id = $2`,
      [status, req.params.id]
    );
    await pool.query(
      `INSERT INTO shipment_status_history (shipment_id, status, note, created_by)
       VALUES ($1, $2, $3, $4)`,
      [req.params.id, status, note || null, req.user.id]
    );

    notification.notifyShipmentStatus(sender_phone, tracking_number, status);

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/admin/shipments/:id/assign — assign driver
router.patch('/shipments/:id/assign', async (req, res) => {
  const { driverId } = req.body;
  if (!driverId) {
    return res.status(400).json({ error: 'driverId is required.' });
  }
  try {
    const shipment = await pool.query(
      `SELECT id, tracking_number, status FROM shipments WHERE id = $1`,
      [req.params.id]
    );
    if (shipment.rows.length === 0) {
      return res.status(404).json({ error: 'Shipment not found.' });
    }
    const driver = await pool.query(
      `SELECT id, first_name, last_name FROM users WHERE id = $1 AND role = 'driver'`,
      [driverId]
    );
    if (driver.rows.length === 0) {
      return res.status(400).json({ error: 'Driver not found.' });
    }

    const shipmentRow = shipment.rows[0];
    const driverRow = driver.rows[0];

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE shipments SET driver_id = $1, updated_at = NOW() WHERE id = $2`,
        [driverId, shipmentRow.id]
      );
      await client.query(
        `INSERT INTO shipment_status_history (shipment_id, status, note, created_by)
         VALUES ($1, $2, $3, $4)`,
        [shipmentRow.id, shipmentRow.status, `Assigned to driver ${driverRow.first_name} ${driverRow.last_name}`, req.user.id]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }

    res.json({ success: true });
  } catch (err) {
    console.error('Assign driver error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/drivers
router.get('/drivers', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id, u.first_name, u.last_name, u.email, u.phone, d.license_number, d.is_active, d.current_lat, d.current_lng
       FROM users u JOIN drivers d ON u.id = d.user_id
       WHERE u.role = 'driver'`
    );
    res.json({ drivers: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/reports
router.get('/reports', async (req, res) => {
  const { period = 'week' } = req.query;
  let interval;
  if (period === 'day') interval = '24 hours';
  else if (period === 'week') interval = '7 days';
  else if (period === 'month') interval = '30 days';
  else interval = '7 days';

  try {
    const shipments = await pool.query(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) as delivered,
              SUM(CASE WHEN status IN ('failed','cancelled') THEN 1 ELSE 0 END) as failed
       FROM shipments WHERE created_at >= NOW() - $1::interval`,
      [interval]
    );
    const revenue = await pool.query(
      `SELECT COALESCE(SUM(amount), 0) as total FROM payments
       WHERE status = 'success' AND created_at >= NOW() - $1::interval`,
      [interval]
    );
    res.json({
      shipments: shipments.rows[0],
      revenue: revenue.rows[0],
      period
    });
  } catch (err) {
    console.error('Admin reports error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/customers
router.get('/customers', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id, u.first_name, u.last_name, u.email, u.phone, u.created_at,
              (SELECT COUNT(*) FROM shipments WHERE user_id = u.id) as shipment_count
       FROM users u WHERE u.role = 'customer' ORDER BY u.created_at DESC`
    );
    res.json({ customers: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/fleet
router.get('/fleet', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT v.*, u.first_name AS driver_first, u.last_name AS driver_last
       FROM vehicles v LEFT JOIN users u ON v.driver_id = u.id ORDER BY v.created_at DESC`
    );
    res.json({ vehicles: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// POST /api/admin/invoices — create invoice
router.post('/invoices', async (req, res) => {
  const { userId, shipmentId, amount, dueDate } = req.body;
  if (!userId || !amount) {
    return res.status(400).json({ error: 'userId and amount are required.' });
  }
  try {
    const invoiceNumber = generateInvoiceNumber();
    const result = await pool.query(
      `INSERT INTO invoices (user_id, invoice_number, shipment_id, amount, due_date)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [userId, invoiceNumber, shipmentId || null, amount, dueDate || null]
    );
    res.status(201).json({ invoice: result.rows[0] });
  } catch (err) {
    console.error('Create invoice error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// PATCH /api/admin/invoices/:id/status — update invoice status
router.patch('/invoices/:id/status', async (req, res) => {
  const { status } = req.body;
  const validStatuses = ['pending', 'paid', 'overdue', 'cancelled'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid status. Must be one of: ' + validStatuses.join(', ') });
  }
  try {
    if (status === 'paid') {
      await pool.query(
        `UPDATE invoices SET status = $1, paid_at = NOW(), updated_at = NOW() WHERE id = $2`,
        [status, req.params.id]
      );
    } else {
      await pool.query(
        `UPDATE invoices SET status = $1, updated_at = NOW() WHERE id = $2`,
        [status, req.params.id]
      );
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Update invoice status error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

// GET /api/admin/invoices
router.get('/invoices', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT i.*, u.first_name, u.last_name, s.tracking_number
       FROM invoices i
       LEFT JOIN users u ON i.user_id = u.id
       LEFT JOIN shipments s ON i.shipment_id = s.id
       ORDER BY i.created_at DESC`
    );
    res.json({ invoices: result.rows });
  } catch (err) {
    console.error('Admin invoices error:', err);
    res.status(500).json({ error: 'Internal server error.' });
  }
});

module.exports = router;
