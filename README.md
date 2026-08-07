# Sharon's Route — Logistics Platform

Nigerian logistics platform for last-mile delivery, ecommerce fulfillment, warehousing, and freight haulage.

## Quick Start

```bash
npm install
cp .env.example .env   # Fill in your credentials
npm run db:migrate      # Create Postgres tables
npm start               # http://localhost:3000
```

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `JWT_SECRET` | Yes | Secret key for JWT signing |
| `PAYSTACK_PUBLIC_KEY` | Yes | Paystack public key (live or test) |
| `PAYSTACK_SECRET_KEY` | Yes | Paystack secret key |
| `SMS_PROVIDER_API_KEY` | For notifications | Termii or Africa's Talking API key |
| `WHATSAPP_PROVIDER_API_KEY` | For notifications | WhatsApp Business API key |
| `COMPANY_PHONE` | Contact pages | Company phone number |
| `COMPANY_EMAIL` | Contact pages | Company email address |
| `WHATSAPP_NUMBER` | WhatsApp links | WhatsApp business number |

## Architecture

```
/
├── index.html              # Homepage (client-signed-off)
├── server.cjs              # Express server
├── styles/
│   ├── tokens.css          # Design tokens (colors, spacing, typography)
│   └── base.css            # Base styles, components, utilities
├── pages/                  # Phase 1 — Marketing site
│   ├── services/
│   ├── quote.html
│   ├── track.html
│   ├── coverage.html
│   ├── about.html
│   ├── blog/
│   ├── careers.html
│   ├── contact.html
│   ├── faq.html
│   ├── terms.html
│   └── privacy.html
├── auth/                   # Phase 2 — Auth pages
│   ├── login.html
│   ├── signup.html
│   └── reset-password.html
├── dashboard/              # Phase 2 — Customer portal
│   ├── index.html
│   ├── book.html
│   ├── shipments.html
│   ├── wallet.html
│   ├── support.html
│   └── profile.html
├── okehie/                # Phase 3 — Admin panel (staff, role-gated)
│   ├── login.html
│   ├── index.html
│   ├── shipments.html
│   ├── drivers.html
│   ├── fleet.html
│   ├── customers.html
│   ├── invoicing.html
│   └── reports.html
└── backend/
    ├── migrations/
    │   └── 001_initial_schema.sql
    └── src/
        ├── db/pool.cjs
        ├── middleware/auth.cjs
        ├── routes/
        │   ├── auth.cjs
        │   ├── shipments.cjs
        │   ├── payments.cjs
        │   ├── support.cjs
        │   ├── wallet.cjs
        │   └── admin.cjs
        └── services/
            └── notification.cjs
```

## Key Decisions

- **Design tokens** in `styles/tokens.css` — single source of truth for brand colors, spacing, typography
- **Mobile-first** — tested at 375px first, then 1440px
- **NDPR-compliant** privacy policy, no raw personal data in client-side logs
- **State/LGA dropdowns** — structured data for all 36 states + FCT
- **Notification service** abstracted behind an interface — swap Termii for Africa's Talking without code changes
- **Paystack** for all payment processing (card, bank transfer, USSD)

## Outstanding (Placeholder Values)

- [ ] CAC registration number
- [ ] Paystack live keys
- [ ] SMS/WhatsApp provider keys
- [ ] JWT secret
- [ ] Office addresses
- [ ] Team member names and photos
- [ ] Company phone/email
- [ ] WhatsApp business number
