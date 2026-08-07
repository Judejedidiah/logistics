-- Sharon's Route — PostgreSQL Schema
-- Migration 003: Google OAuth support

-- Google-authenticated users have no password, so the hash must be nullable.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

-- Identifier returned by Google for an account (stable per user).
ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id VARCHAR(255);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON users(google_id);
