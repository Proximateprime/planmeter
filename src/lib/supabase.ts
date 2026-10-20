import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export class ConfigError extends Error {}

let cachedClient: SupabaseClient | null = null;

/**
 * Lazily creates the Supabase client from Vite env vars. Throws ConfigError
 * (never crashes the whole app) when the env vars are missing, so callers can
 * show a friendly config-error state instead of a blank page.
 */
export function getSupabaseClient(): SupabaseClient {
  if (cachedClient) return cachedClient;

  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new ConfigError(
      'PlanMeter is missing its Supabase configuration (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). ' +
        'If you are deploying this, set those environment variables and rebuild.',
    );
  }

  cachedClient = createClient(url, anonKey, {
    auth: { persistSession: false },
  });
  return cachedClient;
}
