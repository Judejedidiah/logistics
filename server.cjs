require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const pool = require('./backend/src/db/pool.cjs');
const { testConnection: connectDB, getStatus: getDBStatus } = pool;
const { getClient: getSupabase } = require('./backend/src/db/supabaseClient.cjs');

const app = express();
const PORT = process.env.PORT || 5001;

app.use(cors());
app.use(compression());

// Paystack signs the raw request body. Parse webhook payloads as a Buffer so
// the HMAC can be verified byte-for-byte; later body parsers skip via req._body.
app.use('/api/payments/webhook', express.raw({ type: '*/*' }));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(express.static(path.join(__dirname, 'public')));
app.use('/styles', express.static(path.join(__dirname, 'styles')));
app.use('/assets', express.static(path.join(__dirname, 'assets')));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/api/', apiLimiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false
});

// Health check — reports DB status without exposing sensitive details
app.get('/api/health', (req, res) => {
  const db = getDBStatus();
  const supabase = getSupabase();
  res.json({
    status: db.connected ? 'ok' : 'degraded',
    database: db.connected ? 'connected' : 'disconnected',
    supabase: supabase ? 'initialized' : 'not configured',
    timestamp: new Date().toISOString()
  });
});

// Mount backend route modules
const authRoutes = require('./backend/src/routes/auth.cjs');
const profileRoutes = require('./backend/src/routes/profile.cjs');
const shipmentRoutes = require('./backend/src/routes/shipments.cjs');
const paymentRoutes = require('./backend/src/routes/payments.cjs');
const supportRoutes = require('./backend/src/routes/support.cjs');
const walletRoutes = require('./backend/src/routes/wallet.cjs');
const adminRoutes = require('./backend/src/routes/admin.cjs');
const driverRoutes = require('./backend/src/routes/drivers.cjs');
const pricingRoutes = require('./backend/src/routes/pricing.cjs');

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/signup', authLimiter);
app.use('/api/auth/google', authLimiter);
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/shipments', shipmentRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/support', supportRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/drivers', driverRoutes);
app.use('/api/pricing', pricingRoutes);

// Legacy routes
const apiRouter = express.Router();
const { calculateQuote } = require('./backend/src/routes/pricing.cjs');
apiRouter.post('/quote', (req, res) => {
  const { weight, urgency, service } = req.body;
  const estimatedCost = calculateQuote({ service, urgency, weight });
  res.json({ estimatedCost, currency: 'NGN', validUntil: new Date(Date.now() + 86400000).toISOString() });
});
apiRouter.post('/contact', async (req, res) => {
  const { name, email, phone, subject, message } = req.body;
  if (!name || !email || !message) {
    return res.status(400).json({ error: 'Name, email, and message are required.' });
  }
  try {
    await pool.query(
      `INSERT INTO contact_submissions (name, email, phone, subject, message) VALUES ($1, $2, $3, $4, $5)`,
      [name, email, phone, subject, message]
    );
    res.json({ success: true, message: 'Thank you. We will respond within 2 business hours.' });
  } catch (err) {
    console.error('Contact save error:', err);
    res.status(500).json({ error: 'Could not submit your message. Please try again.' });
  }
});
apiRouter.post('/careers/apply', async (req, res) => {
  const { position, full_name, email, phone, message } = req.body;
  if (!position || !full_name || !email || !phone) {
    return res.status(400).json({ error: 'Position, full name, email, and phone are required.' });
  }
  try {
    await pool.query(
      `INSERT INTO career_applications (position, full_name, email, phone, message) VALUES ($1, $2, $3, $4, $5)`,
      [position, full_name, email, phone, message]
    );
    res.json({ success: true, message: 'Application received. We will be in touch within 5 business days.' });
  } catch (err) {
    console.error('Career apply error:', err);
    res.status(500).json({ error: 'Could not submit your application. Please try again.' });
  }
});
app.use('/api', apiRouter);

// Serve HTML pages
const pagesDir = path.join(__dirname, 'pages');
const pageRoutes = [
  { route: '/services', file: 'services/index.html' },
  { route: '/services/last-mile-delivery', file: 'services/last-mile-delivery.html' },
  { route: '/services/ecommerce-fulfillment', file: 'services/ecommerce-fulfillment.html' },
  { route: '/services/warehousing', file: 'services/warehousing.html' },
  { route: '/services/freight-haulage', file: 'services/freight-haulage.html' },
  { route: '/quote', file: 'quote.html' },
  { route: '/track', file: 'track.html' },
  { route: '/coverage', file: 'coverage.html' },
  { route: '/about', file: 'about.html' },
  { route: '/blog', file: 'blog/index.html' },
  { route: '/blog/welcome-to-shipping-with-sharons', file: 'blog/welcome-to-shipping-with-sharons.html' },
  { route: '/blog/nigerian-logistics-guide', file: 'blog/nigerian-logistics-guide.html' },
  { route: '/blog/choosing-delivery-partner', file: 'blog/choosing-delivery-partner.html' },
  { route: '/careers', file: 'careers.html' },
  { route: '/contact', file: 'contact.html' },
  { route: '/faq', file: 'faq.html' },
  { route: '/terms', file: 'terms.html' },
  { route: '/privacy', file: 'privacy.html' },
  { route: '/auth/login', file: '../auth/login.html' },
  { route: '/auth/signup', file: '../auth/signup.html' },
  { route: '/auth/reset-password', file: '../auth/reset-password.html' },
  { route: '/dashboard', file: '../dashboard/index.html' },
  { route: '/dashboard/book', file: '../dashboard/book.html' },
  { route: '/dashboard/shipments', file: '../dashboard/shipments.html' },
  { route: '/dashboard/wallet', file: '../dashboard/wallet.html' },
  { route: '/dashboard/support', file: '../dashboard/support.html' },
  { route: '/dashboard/profile', file: '../dashboard/profile.html' },
  { route: '/okehie', file: '../okehie/index.html' },
  { route: '/okehie/login', file: '../okehie/login.html' },
  { route: '/okehie/shipments', file: '../okehie/shipments.html' },
  { route: '/okehie/drivers', file: '../okehie/drivers.html' },
  { route: '/okehie/fleet', file: '../okehie/fleet.html' },
  { route: '/okehie/customers', file: '../okehie/customers.html' },
  { route: '/okehie/invoicing', file: '../okehie/invoicing.html' },
  { route: '/okehie/reports', file: '../okehie/reports.html' },
];

pageRoutes.forEach(({ route, file }) => {
  app.get(route, (req, res) => {
    res.sendFile(path.join(pagesDir, file));
  });
});

// Legacy /admin routes redirect to the /okehie oversight portal
const legacyAdminRoutes = [
  ['/admin', '/okehie'],
  ['/admin/shipments', '/okehie/shipments'],
  ['/admin/drivers', '/okehie/drivers'],
  ['/admin/fleet', '/okehie/fleet'],
  ['/admin/customers', '/okehie/customers'],
  ['/admin/invoicing', '/okehie/invoicing'],
  ['/admin/reports', '/okehie/reports']
];
legacyAdminRoutes.forEach(([from, to]) => {
  app.get(from, (req, res) => {
    res.redirect(301, to);
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

async function start() {
  const dbOk = await connectDB();
  if (!dbOk) {
    console.log('');
    console.log('╔══════════════════════════════════════════════════════════╗');
    console.log('║  Supabase Postgres is not available.                   ║');
    console.log('║  Static pages and frontend assets will still be served.║');
    console.log('║  API routes that require the database will return 500. ║');
    console.log('║                                                       ║');
    console.log('║  To fix: check DATABASE_URL in .env, then run:        ║');
    console.log('║    npm run db:migrate                                  ║');
    console.log('╚══════════════════════════════════════════════════════════╝');
    console.log('');
  }

  app.listen(PORT, () => {
    console.log(`Sharon's Route running on http://localhost:${PORT}`);
  });
}

start();
