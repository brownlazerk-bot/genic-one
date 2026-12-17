import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getServerConfig } from '../config/env.ts';

export function isSupabaseConfigured(): boolean {
  const { supabaseUrl, supabaseAnonKey } = getServerConfig();
  return Boolean(supabaseUrl && supabaseAnonKey);
}

export function isSupabaseAdminConfigured(): boolean {
  const { supabaseUrl, supabaseServiceRoleKey } = getServerConfig();
  return Boolean(supabaseUrl && supabaseServiceRoleKey);
}

export function createPublicSupabaseClient(): SupabaseClient {
  const { supabaseUrl, supabaseAnonKey } = getServerConfig();
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Supabase URL and Anon Key are not configured.');
  }
  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  const { supabaseUrl, supabaseAnonKey } = getServerConfig();
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Supabase URL and Anon Key are not configured.');
  }
  return createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function createAdminSupabaseClient(): SupabaseClient | null {
  const { supabaseUrl, supabaseServiceRoleKey } = getServerConfig();
  if (!supabaseUrl || !supabaseServiceRoleKey) {
    return null;
  }
  return createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
