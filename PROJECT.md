# Sharon's Route — Logistics Platform

## Brand
- **Company:** Sharon's Route (Nigeria)
- **Primary logo:** Navy "Sharon's" + orange "Route" wordmark, mark with off-white circle and navy checkmark (light-background lockup)
- **Reversed logo:** White text, lime checkmark — used only on dark/navy surfaces (footer, dark hero overlays)
- **Palette:** Navy `#0B1F3A`, Orange `#FF6B00`, Lime `#B4FF39`, Cream `#F7F7F5`

## Typography
- **Headings:** Sora
- **Body:** Manrope
- **Scale:** Consistent with index.html

## Tech Stack
- **Frontend:** Vanilla HTML/CSS/JS with design tokens system
- **Backend:** Node.js (server.cjs), Express
- **Database:** PostgreSQL with Redis for session/cache
- **Auth:** JWT-based email + password
- **Payments:** Paystack integration
- **SMS/WhatsApp:** Termii or Africa's Talking (abstracted behind interface)
- **Maps:** Leaflet with CartoDB light tiles
- **Maps data:** State/LGA structured dropdowns (36 states + FCT)

## Architecture
- Marketing site (public pages)
- Customer portal (authenticated)
- Admin/ops panel (role-based access)

## Outstanding Decisions
- [CAC NUMBER — TO BE PROVIDED]
- [PAYSTACK PUBLIC KEY — TO BE PROVIDED]
- [PAYSTACK SECRET KEY — TO BE PROVIDED]
- [SMS PROVIDER API KEY — TO BE PROVIDED]
- [WHATSAPP PROVIDER API KEY — TO BE PROVIDED]
- [JWT SECRET — TO BE PROVIDED]
- [DATABASE URL — TO BE PROVIDED]
- [REDIS URL — TO BE PROVIDED]
- [WHATSAPP BUSINESS NUMBER — TO BE PROVIDED]
- [COMPANY EMAIL — TO BE PROVIDED]
- [COMPANY PHONE — TO BE PROVIDED]
- [LAGOS HUB ADDRESS — TO BE PROVIDED]
- [TEAM MEMBER NAMES/PHOTOS — TO BE PROVIDED]

## Routes / Pages
### Phase 1 — Marketing Site
- `/` — Homepage (index.html)
- `/services` — Services overview
- `/services/last-mile-delivery`
- `/services/ecommerce-fulfillment`
- `/services/warehousing`
- `/services/freight-haulage`
- `/quote` — Quote request form
- `/track` — Public tracking
- `/coverage` — Coverage map
- `/about` — About us
- `/blog` — Blog index
- `/blog/:slug` — Blog post
- `/careers` — Careers
- `/contact` — Contact
- `/faq` — FAQ
- `/terms` — Terms of service
- `/privacy` — Privacy policy (NDPR-aligned)

### Phase 2 — Customer Portal
- `/auth/signup`
- `/auth/login`
- `/auth/reset-password`
- `/dashboard`
- `/dashboard/book`
- `/dashboard/shipments`
- `/dashboard/wallet`
- `/dashboard/support`
- `/dashboard/profile`

### Phase 3 — Admin Panel (Okehie)
Role-gated staff portal. Only `admin`/`ops` accounts may view these pages;
access is enforced client-side (JWT role + `GET /api/auth/me` session check)
and all data endpoints are role-protected server-side.
- `/okehie/login` — Staff sign-in (redirects to `/dashboard` for non-staff)
- `/okehie` — Oversight landing (stats + module links)
- `/okehie/shipments`
- `/okehie/drivers`
- `/okehie/fleet`
- `/okehie/customers`
- `/okehie/invoicing`
- `/okehie/reports`

## Database Tables
- users
- shipments
- addresses
- payments
- wallets
- wallet_transactions
- support_tickets
- support_messages
- drivers
- vehicles
- fleet_maintenance
- invoices
- blog_posts
- contact_submissions
- quote_requests
- career_applications
- state_lga

## Compliance
- NDPR-aligned privacy policy
- Structured state/LGA dropdowns
- Documented lawful basis for all personal data collection
- No raw personal data logged client-side or in public API responses
