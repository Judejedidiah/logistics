const express = require('express');
const router = express.Router();

// Base rates per service type (NGN)
const BASE_RATES = {
  'last-mile': 2500,
  ecommerce: 1500,
  warehousing: 500,
  freight: null
};

// Urgency multipliers
const URGENCY_MULTIPLIERS = {
  standard: 1,
  express: 1.5,
  'same-day': 2
};

// Package type size factors
const PACKAGE_FACTORS = {
  document: 0.5,
  parcel: 1,
  pallet: 2,
  freight: 3
};

function calculateQuote({ service, urgency, weight, packageType }) {
  const w = Math.max(weight || 1, 0.1);
  const multiplier = URGENCY_MULTIPLIERS[urgency] || 1;
  const pkgFactor = PACKAGE_FACTORS[packageType] || 1;

  let baseRate;
  if (service === 'freight') {
    baseRate = w * 150;
  } else {
    baseRate = (BASE_RATES[service] || 2500) * pkgFactor;
  }

  const total = Math.round(baseRate * multiplier * Math.max(w, 1));
  return total;
}

// POST /api/pricing/quote — calculate shipping cost
router.post('/quote', (req, res) => {
  const { service, urgency, weight, packageType } = req.body;
  if (!service || !urgency || weight == null) {
    return res.status(400).json({ error: 'service, urgency, and weight are required.' });
  }
  const estimatedCost = calculateQuote({ service, urgency, weight, packageType });
  res.json({
    estimatedCost,
    currency: 'NGN',
    breakdown: {
      service,
      urgency,
      weight,
      packageType: packageType || 'parcel'
    },
    validUntil: new Date(Date.now() + 86400000).toISOString()
  });
});

module.exports = router;
module.exports.calculateQuote = calculateQuote;