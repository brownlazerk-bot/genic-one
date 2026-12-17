import { createClient, type SupabaseClient } from '@supabase/supabase-js';

interface PublicConfigResponse {
  supabaseUrl: string;
  supabaseAnonKey: string;
  configured: boolean;
}

let clientInstance: SupabaseClient | null = null;
let initPromise: Promise<SupabaseClient | null> | null = null;
let configuredFlag = false;

export async function initializeSupabase(): Promise<SupabaseClient | null> {
  if (clientInstance) return clientInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    let url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
    let anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

    if (!url || !anonKey) {
      try {
        const res = await fetch('/api/public-config', { credentials: 'same-origin' });
        if (res.ok) {
          const data = (await res.json()) as PublicConfigResponse;
          url = data.supabaseUrl?.trim() || '';
          anonKey = data.supabaseAnonKey?.trim() || '';
        }
      } catch {
        // Public config endpoint unavailable; remain unconfigured
      }
    }

    if (!url || !anonKey) {
      configuredFlag = false;
      return null;
    }

    try {
      url = new URL(url).origin;
    } catch {
      url = url.replace(/\/+$/, '');
    }

    configuredFlag = true;
    clientInstance = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'genic_supabase_auth',
      },
    });

    return clientInstance;
  })();

  return initPromise;
}

export function getSupabaseClient(): SupabaseClient | null {
  return clientInstance;
}

export function isSupabaseConfiguredClient(): boolean {
  return configuredFlag;
}
