import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { env } from '../../config/env';

let cachedClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(env.supabaseEnabled && env.supabaseUrl && env.supabaseServiceRoleKey);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    cachedClient = createClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedClient;
}

export async function checkSupabaseHealth(): Promise<{
  enabled: boolean;
  configured: boolean;
  reachable: boolean;
  trainTable: string;
  rowCount: number | null;
  error?: string;
}> {
  if (!env.supabaseEnabled) {
    return {
      enabled: false,
      configured: Boolean(env.supabaseUrl && env.supabaseServiceRoleKey),
      reachable: false,
      trainTable: env.supabaseTrainTable,
      rowCount: null,
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      enabled: true,
      configured: false,
      reachable: false,
      trainTable: env.supabaseTrainTable,
      rowCount: null,
      error: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.',
    };
  }

  const { count, error } = await client
    .from(env.supabaseTrainTable)
    .select('"Train No"', { count: 'exact' })
    .limit(1);

  if (error) {
    return {
      enabled: true,
      configured: true,
      reachable: false,
      trainTable: env.supabaseTrainTable,
      rowCount: null,
      error: error.message || error.hint || `Supabase error (${error.code || '403'})`,
    };
  }

  return {
    enabled: true,
    configured: true,
    reachable: true,
    trainTable: env.supabaseTrainTable,
    rowCount: count ?? 0,
  };
}
