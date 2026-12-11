import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Please check your .env file.');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    // Supabase will auto-refresh access tokens using the refresh token
    // Access tokens typically expire in 1 hour, but refresh tokens last much longer (default 7+ days)
    // This keeps users logged in for extended periods without re-authentication
    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
  }
});

