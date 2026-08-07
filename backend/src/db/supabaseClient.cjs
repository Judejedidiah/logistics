const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

let supabase = null;
let initialized = false;

function getClient() {
  if (initialized) return supabase;

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.warn('SUPABASE_URL and SUPABASE_ANON_KEY must be set in .env for Supabase client features.');
    return null;
  }

  supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  initialized = true;
  return supabase;
}

module.exports = { getClient };
