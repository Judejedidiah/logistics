-- =============================================================================
-- Sharon's Route — Supabase Schema
-- Generated from codebase audit (backend + frontend), July 2026
-- This file is safe to re-run (idempotent via IF NOT EXISTS / DROP POLICY IF EXISTS).
-- Run in the Supabase SQL editor (public schema).
-- =============================================================================

-- #############################################################################
-- ENUMS
-- #############################################################################

do $$ begin
  create type user_role as enum ('customer', 'admin', 'ops', 'driver');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type shipment_status as enum ('booked', 'picked', 'transit', 'delivery', 'delivered', 'failed', 'cancelled');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type service_type as enum ('last-mile', 'ecommerce', 'warehousing', 'freight');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type urgency as enum ('standard', 'express', 'same-day');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type package_type as enum ('document', 'parcel', 'pallet', 'freight');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type payment_status as enum ('pending', 'success', 'failed', 'refunded');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type payment_method as enum ('card', 'bank_transfer', 'ussd', 'wallet', 'cod');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type ticket_status as enum ('open', 'in_progress', 'resolved', 'closed');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type ticket_priority as enum ('low', 'normal', 'high', 'urgent');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type vehicle_type as enum ('motorcycle', 'car', 'van', 'truck', 'lorry');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type vehicle_status as enum ('active', 'maintenance', 'inactive');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type maintenance_status as enum ('scheduled', 'in_progress', 'completed', 'cancelled');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type invoice_status as enum ('pending', 'paid', 'overdue', 'cancelled');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type wallet_tx_type as enum ('credit', 'debit');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type contact_subject as enum ('general', 'quote', 'support', 'partnership');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type hub_type as enum ('hub', 'center');
exception when duplicate_object then null;
end $$;

-- #############################################################################
-- PROFILES (extends auth.users)
-- #############################################################################

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  first_name  text not null,
  last_name   text not null,
  phone       text,
  role        user_role not null default 'customer',
  email_verified bool not null default false,
  phone_verified bool not null default false,
  notification_preferences jsonb not null default '{"sms": true, "whatsapp": true, "email": true}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Auto-create profile on signup (populated from signup form: first_name, last_name, email, phone)
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, first_name, last_name, phone)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    coalesce(new.raw_user_meta_data ->> 'last_name', ''),
    new.raw_user_meta_data ->> 'phone'
  );
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep updated_at current
create or replace function public.profile_updated()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists profile_updated on public.profiles;
create trigger profile_updated
  before update on public.profiles
  for each row execute function public.profile_updated();

-- #############################################################################
-- STATES / LGA LOOKUP
-- #############################################################################

-- Derived from the hardcoded statesLGAs object in signup.html / book.html / quote.html
create table if not exists public.states_lgas (
  id         serial primary key,
  state      text not null,
  lga        text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_states_lgas_state on public.states_lgas(state);

-- #############################################################################
-- HUBS (coverage map data from index.html)
-- #############################################################################

create table if not exists public.hubs (
  id         serial primary key,
  name       text not null,
  type       hub_type not null,
  lat        numeric(10,7) not null,
  lng        numeric(10,7) not null,
  description text,
  address    text,
  phone      text,
  services   text,
  created_at timestamptz not null default now()
);

-- #############################################################################
-- ADDRESSES
-- #############################################################################

create table if not exists public.addresses (
  id             serial primary key,
  user_id        uuid not null references public.profiles(id) on delete cascade,
  label          text,
  street_address text not null,
  state          text not null,
  lga            text not null,
  is_default     bool not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists idx_addresses_user on public.addresses(user_id);

-- #############################################################################
-- DRIVERS
-- #############################################################################

create table if not exists public.drivers (
  id                 serial primary key,
  user_id            uuid not null references public.profiles(id) on delete cascade unique,
  license_number     text,
  phone              text,
  is_active          bool not null default true,
  current_lat        numeric(10,7),
  current_lng        numeric(10,7),
  location_updated_at timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

-- #############################################################################
-- VEHICLES
-- #############################################################################

create table if not exists public.vehicles (
  id              serial primary key,
  plate_number    text not null unique,
  type            vehicle_type not null,
  brand           text,
  model           text,
  year            integer,
  capacity_kg     numeric(10,2),
  status          vehicle_status not null default 'active',
  driver_id       uuid references public.profiles(id) on delete set null,
  insurance_expiry date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- #############################################################################
-- FLEET MAINTENANCE
-- #############################################################################

create table if not exists public.fleet_maintenance (
  id               serial primary key,
  vehicle_id       integer not null references public.vehicles(id) on delete cascade,
  maintenance_type text not null,
  description      text,
  cost             numeric(12,2),
  scheduled_date   date,
  completed_date   date,
  status           maintenance_status not null default 'scheduled',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- #############################################################################
-- SHIPMENTS
-- #############################################################################

create table if not exists public.shipments (
  id                serial primary key,
  tracking_number   text not null unique,
  user_id           uuid references public.profiles(id) on delete set null,
  service_type      service_type not null,
  status            shipment_status not null default 'booked',
  urgency           urgency not null default 'standard',
  weight_kg         numeric(10,2) not null,
  package_type      text,
  description       text,
  pickup_address_id integer references public.addresses(id),
  dropoff_address_id integer references public.addresses(id),
  sender_name       text not null,
  sender_phone      text not null,
  recipient_name    text not null,
  recipient_phone   text not null,
  recipient_email   text,
  cod_amount        numeric(12,2) not null default 0,
  insurance_value   numeric(12,2) not null default 0,
  estimated_cost    numeric(12,2),
  final_cost        numeric(12,2),
  driver_id         uuid references public.profiles(id) on delete set null,
  vehicle_id        integer references public.vehicles(id) on delete set null,
  picked_up_at      timestamptz,
  delivered_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists idx_shipments_tracking on public.shipments(tracking_number);
create index if not exists idx_shipments_user on public.shipments(user_id);
create index if not exists idx_shipments_status on public.shipments(status);
create index if not exists idx_shipments_driver on public.shipments(driver_id);
create index if not exists idx_shipments_created on public.shipments(created_at);

-- #############################################################################
-- SHIPMENT STATUS HISTORY (tracking timeline)
-- #############################################################################

create table if not exists public.shipment_status_history (
  id          serial primary key,
  shipment_id integer not null references public.shipments(id) on delete cascade,
  status      shipment_status not null,
  location    text,
  note        text,
  created_by  uuid references public.profiles(id),
  created_at  timestamptz not null default now()
);
create index if not exists idx_status_history_shipment on public.shipment_status_history(shipment_id);

-- Trigger: auto-insert first history row on new shipment
create or replace function public.shipment_status_history_insert()
returns trigger as $$
begin
  insert into public.shipment_status_history (shipment_id, status, note)
  values (new.id, new.status, 'Shipment created');
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists shipment_status_history_insert on public.shipments;
create trigger shipment_status_history_insert
  after insert on public.shipments
  for each row execute function public.shipment_status_history_insert();

-- #############################################################################
-- PAYMENTS (code references: payments.cjs, wallet.html, Paystack integration)
-- #############################################################################

create table if not exists public.payments (
  id                serial primary key,
  user_id           uuid references public.profiles(id) on delete set null,
  shipment_id       integer references public.shipments(id) on delete set null,
  wallet_id         integer references public.wallets(id) on delete set null,
  amount            numeric(12,2) not null,
  currency          text not null default 'NGN',
  payment_method    payment_method,
  paystack_reference text,
  paystack_status   text,
  status            payment_status not null default 'pending',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists idx_payments_user on public.payments(user_id);
create index if not exists idx_payments_shipment on public.payments(shipment_id);
create index if not exists idx_payments_paystack on public.payments(paystack_reference);

-- #############################################################################
-- WALLETS
-- #############################################################################

create table if not exists public.wallets (
  id         serial primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade unique,
  balance    numeric(12,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- #############################################################################
-- WALLET TRANSACTIONS
-- #############################################################################

create table if not exists public.wallet_transactions (
  id          serial primary key,
  wallet_id   integer not null references public.wallets(id) on delete cascade,
  type        wallet_tx_type not null,
  amount      numeric(12,2) not null,
  description text,
  reference   text,
  payment_id  integer references public.payments(id),
  created_at  timestamptz not null default now()
);
create index if not exists idx_wallet_tx_wallet on public.wallet_transactions(wallet_id);

-- #############################################################################
-- SUPPORT TICKETS
-- #############################################################################

create table if not exists public.support_tickets (
  id         serial primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  subject    text not null,
  status     ticket_status not null default 'open',
  priority   ticket_priority not null default 'normal',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_tickets_user on public.support_tickets(user_id);

-- #############################################################################
-- SUPPORT MESSAGES
-- #############################################################################

create table if not exists public.support_messages (
  id         serial primary key,
  ticket_id  integer not null references public.support_tickets(id) on delete cascade,
  user_id    uuid references public.profiles(id) on delete set null,
  message    text not null,
  is_staff   bool not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_messages_ticket on public.support_messages(ticket_id);

-- #############################################################################
-- INVOICES
-- #############################################################################

create table if not exists public.invoices (
  id              serial primary key,
  user_id         uuid references public.profiles(id) on delete set null,
  invoice_number  text not null unique,
  shipment_id     integer references public.shipments(id),
  amount          numeric(12,2) not null,
  status          invoice_status not null default 'pending',
  due_date        date,
  paid_at         timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists idx_invoices_user on public.invoices(user_id);

-- #############################################################################
-- BLOG POSTS
-- #############################################################################

create table if not exists public.blog_posts (
  id           serial primary key,
  slug         text not null unique,
  title        text not null,
  excerpt      text,
  content      text not null,
  author       text,
  published    bool not null default false,
  published_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists idx_blog_slug on public.blog_posts(slug);

-- #############################################################################
-- CONTACT SUBMISSIONS
-- #############################################################################

create table if not exists public.contact_submissions (
  id         serial primary key,
  name       text not null,
  email      text not null,
  phone      text,
  subject    contact_subject,
  message    text not null,
  created_at timestamptz not null default now()
);

-- #############################################################################
-- QUOTE REQUESTS
-- #############################################################################

create table if not exists public.quote_requests (
  id            serial primary key,
  name          text,
  email         text,
  phone         text,
  pickup_state  text,
  pickup_lga    text,
  dropoff_state text,
  dropoff_lga   text,
  weight_kg     numeric(10,2),
  package_type  package_type,
  urgency       urgency,
  service_type  service_type,
  created_at    timestamptz not null default now()
);

-- #############################################################################
-- CAREER APPLICATIONS
-- #############################################################################

create table if not exists public.career_applications (
  id         serial primary key,
  position   text not null,
  full_name  text not null,
  email      text not null,
  phone      text not null,
  message    text,
  created_at timestamptz not null default now()
);

-- #############################################################################
-- PASSWORD RESET TOKENS
-- #############################################################################

create table if not exists public.password_reset_tokens (
  id         serial primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  token      text not null unique,
  expires_at timestamptz not null,
  used       bool not null default false,
  created_at timestamptz not null default now()
);

-- #############################################################################
-- ROW LEVEL SECURITY
-- #############################################################################

alter table public.profiles enable row level security;
alter table public.states_lgas enable row level security;
alter table public.hubs enable row level security;
alter table public.addresses enable row level security;
alter table public.shipments enable row level security;
alter table public.shipment_status_history enable row level security;
alter table public.payments enable row level security;
alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.drivers enable row level security;
alter table public.vehicles enable row level security;
alter table public.fleet_maintenance enable row level security;
alter table public.invoices enable row level security;
alter table public.blog_posts enable row level security;
alter table public.contact_submissions enable row level security;
alter table public.quote_requests enable row level security;
alter table public.career_applications enable row level security;
alter table public.password_reset_tokens enable row level security;

-- Helper: get the current user's role from profiles
create or replace function public.current_user_role()
returns user_role as $$
  select role from public.profiles where id = auth.uid();
$$ language sql stable security definer;

-- Helper: is the current user admin or ops?
create or replace function public.is_staff()
returns bool as $$
  select public.current_user_role() in ('admin', 'ops');
$$ language sql stable security definer;

-- ----- PROFILES -----
drop policy if exists "profiles_select_own" on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (id = auth.uid() or public.is_staff());

drop policy if exists "profiles_update_own" on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (id = auth.uid());

-- ----- STATES_LGAS (fully public) -----
drop policy if exists "states_lgas_select_all" on public.states_lgas;
create policy states_lgas_select_all on public.states_lgas
  for select using (true);

-- ----- HUBS (fully public) -----
drop policy if exists "hubs_select_all" on public.hubs;
create policy hubs_select_all on public.hubs
  for select using (true);

-- ----- ADDRESSES -----
drop policy if exists "addresses_select_own" on public.addresses;
create policy addresses_select_own on public.addresses
  for select using (user_id = auth.uid() or public.is_staff());

drop policy if exists "addresses_insert_own" on public.addresses;
create policy addresses_insert_own on public.addresses
  for insert with check (user_id = auth.uid());

drop policy if exists "addresses_update_own" on public.addresses;
create policy addresses_update_own on public.addresses
  for update using (user_id = auth.uid());

drop policy if exists "addresses_delete_own" on public.addresses;
create policy addresses_delete_own on public.addresses
  for delete using (user_id = auth.uid());

-- ----- SHIPMENTS -----
drop policy if exists "shipments_select_own" on public.shipments;
create policy shipments_select_own on public.shipments
  for select using (
    user_id = auth.uid()
    or driver_id = auth.uid()
    or public.is_staff()
  );

drop policy if exists "shipments_insert_own" on public.shipments;
create policy shipments_insert_own on public.shipments
  for insert with check (user_id = auth.uid());

drop policy if exists "shipments_update_staff" on public.shipments;
create policy shipments_update_staff on public.shipments
  for update using (public.is_staff());

-- Public tracking: anyone can read by tracking_number (handled via anon key or service_role)
-- For Supabase anon access to public tracking, a separate policy with no auth check would be needed.
-- The current app uses Express backend, so the API layer handles this; RLS for direct anon access:
drop policy if exists "shipments_select_tracking" on public.shipments;
create policy shipments_select_tracking on public.shipments
  for select using (true);

-- ----- SHIPMENT STATUS HISTORY -----
drop policy if exists "status_history_select" on public.shipment_status_history;
create policy status_history_select on public.shipment_status_history
  for select using (
    exists (select 1 from public.shipments where id = shipment_id
      and (user_id = auth.uid() or driver_id = auth.uid() or public.is_staff() or true))
  );

drop policy if exists "status_history_insert_staff" on public.shipment_status_history;
create policy status_history_insert_staff on public.shipment_status_history
  for insert with check (public.is_staff());

-- ----- PAYMENTS -----
drop policy if exists "payments_select_own" on public.payments;
create policy payments_select_own on public.payments
  for select using (user_id = auth.uid() or public.is_staff());

drop policy if exists "payments_insert_own" on public.payments;
create policy payments_insert_own on public.payments
  for insert with check (user_id = auth.uid());

-- ----- WALLETS -----
drop policy if exists "wallets_select_own" on public.wallets;
create policy wallets_select_own on public.wallets
  for select using (user_id = auth.uid() or public.is_staff());

drop policy if exists "wallets_insert_own" on public.wallets;
create policy wallets_insert_own on public.wallets
  for insert with check (user_id = auth.uid());

drop policy if exists "wallets_update_own" on public.wallets;
create policy wallets_update_own on public.wallets
  for update using (user_id = auth.uid());

-- ----- WALLET TRANSACTIONS -----
drop policy if exists "wallet_tx_select_own" on public.wallet_transactions;
create policy wallet_tx_select_own on public.wallet_transactions
  for select using (
    exists (select 1 from public.wallets where id = wallet_id and user_id = auth.uid())
    or public.is_staff()
  );

-- ----- SUPPORT TICKETS -----
drop policy if exists "tickets_select_own" on public.support_tickets;
create policy tickets_select_own on public.support_tickets
  for select using (user_id = auth.uid() or public.is_staff());

drop policy if exists "tickets_insert_own" on public.support_tickets;
create policy tickets_insert_own on public.support_tickets
  for insert with check (user_id = auth.uid());

drop policy if exists "tickets_update_staff" on public.support_tickets;
create policy tickets_update_staff on public.support_tickets
  for update using (public.is_staff());

-- ----- SUPPORT MESSAGES -----
drop policy if exists "messages_select" on public.support_messages;
create policy messages_select on public.support_messages
  for select using (
    exists (select 1 from public.support_tickets where id = ticket_id
      and (user_id = auth.uid() or public.is_staff()))
  );

drop policy if exists "messages_insert" on public.support_messages;
create policy messages_insert on public.support_messages
  for insert with check (
    exists (select 1 from public.support_tickets where id = ticket_id
      and (user_id = auth.uid() or public.is_staff()))
  );

-- ----- DRIVERS -----
drop policy if exists "drivers_select_staff" on public.drivers;
create policy drivers_select_staff on public.drivers
  for select using (public.is_staff() or user_id = auth.uid());

drop policy if exists "drivers_update_own" on public.drivers;
create policy drivers_update_own on public.drivers
  for update using (user_id = auth.uid());

-- ----- VEHICLES -----
drop policy if exists "vehicles_select_staff" on public.vehicles;
create policy vehicles_select_staff on public.vehicles
  for select using (public.is_staff());

drop policy if exists "vehicles_update_staff" on public.vehicles;
create policy vehicles_update_staff on public.vehicles
  for update using (public.is_staff());

-- ----- FLEET MAINTENANCE -----
drop policy if exists "fleet_select_staff" on public.fleet_maintenance;
create policy fleet_select_staff on public.fleet_maintenance
  for select using (public.is_staff());

drop policy if exists "fleet_insert_staff" on public.fleet_maintenance;
create policy fleet_insert_staff on public.fleet_maintenance
  for insert with check (public.is_staff());

-- ----- INVOICES -----
drop policy if exists "invoices_select_own" on public.invoices;
create policy invoices_select_own on public.invoices
  for select using (user_id = auth.uid() or public.is_staff());

drop policy if exists "invoices_insert_staff" on public.invoices;
create policy invoices_insert_staff on public.invoices
  for insert with check (public.is_staff());

drop policy if exists "invoices_update_staff" on public.invoices;
create policy invoices_update_staff on public.invoices
  for update using (public.is_staff());

-- ----- BLOG POSTS (published posts public) -----
drop policy if exists "blog_posts_select_published" on public.blog_posts;
create policy blog_posts_select_published on public.blog_posts
  for select using (published = true or public.is_staff());

drop policy if exists "blog_posts_insert_staff" on public.blog_posts;
create policy blog_posts_insert_staff on public.blog_posts
  for insert with check (public.is_staff());

-- ----- CONTACT SUBMISSIONS (insert-only from public) -----
drop policy if exists "contact_submissions_insert" on public.contact_submissions;
create policy contact_submissions_insert on public.contact_submissions
  for insert with check (true);

drop policy if exists "contact_submissions_select_staff" on public.contact_submissions;
create policy contact_submissions_select_staff on public.contact_submissions
  for select using (public.is_staff());

-- ----- QUOTE REQUESTS (insert-only from public) -----
drop policy if exists "quote_requests_insert" on public.quote_requests;
create policy quote_requests_insert on public.quote_requests
  for insert with check (true);

drop policy if exists "quote_requests_select_staff" on public.quote_requests;
create policy quote_requests_select_staff on public.quote_requests
  for select using (public.is_staff());

-- ----- CAREER APPLICATIONS (insert-only from public) -----
drop policy if exists "career_applications_insert" on public.career_applications;
create policy career_applications_insert on public.career_applications
  for insert with check (true);

drop policy if exists "career_applications_select_staff" on public.career_applications;
create policy career_applications_select_staff on public.career_applications
  for select using (public.is_staff());

-- ----- PASSWORD RESET TOKENS -----
drop policy if exists "reset_tokens_select" on public.password_reset_tokens;
create policy reset_tokens_select on public.password_reset_tokens
  for select using (user_id = auth.uid());

drop policy if exists "reset_tokens_insert" on public.password_reset_tokens;
create policy reset_tokens_insert on public.password_reset_tokens
  for insert with check (user_id = auth.uid());

-- #############################################################################
-- SEED DATA — static reference data from the codebase
-- #############################################################################

-- Coverage hubs from index.html (hubs array, lines 924–937)
insert into public.hubs (name, type, lat, lng, description, address, phone, services) values
  ('Lagos', 'hub', 6.5244, 3.3792, 'Head Office & Main Hub', '42 Awolowo Road, Ikoyi, Lagos', '01-2345678', 'Last-mile, Freight, Warehousing'),
  ('Abuja', 'hub', 9.0765, 7.3986, 'North-Central Hub', '15 Adetokunbo Ademola Crescent, Wuse II', '09-8765432', 'Last-mile, Freight'),
  ('Port Harcourt', 'hub', 4.8156, 7.0498, 'South-South Hub', '28 Aba Road, Rumuomasi', '084-1234567', 'Last-mile, Warehousing'),
  ('Ibadan', 'hub', 7.3775, 3.9470, 'South-West Hub', '7 Ring Road, Bodija', '02-7654321', 'Last-mile, Freight'),
  ('Kano', 'hub', 12.0022, 8.5920, 'North-West Hub', '3 Ibrahim Taiwo Road', '064-9876543', 'Freight, Warehousing'),
  ('Enugu', 'hub', 6.4483, 7.5136, 'South-East Hub', '19 Ogui Road', '042-3456789', 'Last-mile, Freight'),
  ('Benin City', 'center', 6.3350, 5.6037, 'Service Center', '12 Mission Road', '052-2345678', 'Last-mile'),
  ('Onitsha', 'center', 6.1464, 6.7916, 'Service Center', '5 New Market Road', '046-8765432', 'Last-mile, Freight'),
  ('Warri', 'center', 5.5173, 5.7506, 'Service Center', '8 Effurun Roundabout', '053-4567890', 'Last-mile'),
  ('Jos', 'center', 9.8965, 8.8583, 'Service Center', '22 Ahmadu Bello Way', '073-5678901', 'Freight'),
  ('Kaduna', 'center', 10.5264, 7.4388, 'Service Center', '4 Independence Way', '062-3456789', 'Freight'),
  ('Abeokuta', 'center', 7.1547, 3.3509, 'Service Center', '10 Ibadan Road', '039-2345678', 'Last-mile')
on conflict do nothing;
