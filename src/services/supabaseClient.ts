import { createClient, type SupabaseClient } from '@supabase/supabase-js';

interface PublicConfigResponse {
  supabaseUrl: string;
  supabaseAnonKey: string;
  configured: boolean;
}

export type SupabaseConfigIssue = 'missing_secrets' | 'endpoint_unreachable' | null;

let clientInstance: SupabaseClient | null = null;
let initPromise: Promise<SupabaseClient | null> | null = null;
let configuredFlag = false;
let lastConfigIssue: SupabaseConfigIssue = null;

function readHtmlInjectedPublicConfig(): { url: string; anonKey: string } {
  if (typeof document === 'undefined') {
    return { url: '', anonKey: '' };
  }
  try {
    const el = document.getElementById('genic-public-config');
    if (!el?.textContent) return { url: '', anonKey: '' };
    const parsed = JSON.parse(el.textContent) as Partial<PublicConfigResponse>;
    return {
      url: typeof parsed.supabaseUrl === 'string' ? parsed.supabaseUrl.trim() : '',
      anonKey:
        typeof parsed.supabaseAnonKey === 'string'
          ? parsed.supabaseAnonKey.trim()
          : '',
    };
  } catch {
    return { url: '', anonKey: '' };
  }
}

async function fetchPublicConfigOnce(): Promise<{
  url: string;
  anonKey: string;
  issue: SupabaseConfigIssue;
}> {
  const res = await fetch('/api/public-config', {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
    },
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok || !contentType.includes('application/json')) {
    return { url: '', anonKey: '', issue: 'endpoint_unreachable' };
  }

  const data = (await res.json()) as Partial<PublicConfigResponse>;
  const url = typeof data.supabaseUrl === 'string' ? data.supabaseUrl.trim() : '';
  const anonKey =
    typeof data.supabaseAnonKey === 'string' ? data.supabaseAnonKey.trim() : '';

  if (!url || !anonKey) {
    return { url: '', anonKey: '', issue: 'missing_secrets' };
  }

  return { url, anonKey, issue: null };
}

export async function initializeSupabase(): Promise<SupabaseClient | null> {
  if (clientInstance) return clientInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    let url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
    let anonKey =
      (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

    if (!url || !anonKey) {
      const injected = readHtmlInjectedPublicConfig();
      if (injected.url && injected.anonKey) {
        url = injected.url;
        anonKey = injected.anonKey;
      }
    }

    let issue: SupabaseConfigIssue = null;
    if (!url || !anonKey) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const fetched = await fetchPublicConfigOnce();
          url = fetched.url;
          anonKey = fetched.anonKey;
          issue = fetched.issue;
          if (url && anonKey) break;
          // Do not retry immediately if backend explicitly responded with missing_secrets
          if (issue === 'missing_secrets') break;
        } catch {
          issue = 'endpoint_unreachable';
        }
        if (attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
      }
    }

    if (!url || !anonKey) {
      configuredFlag = false;
      lastConfigIssue = issue || 'missing_secrets';
      // Allow future retries instead of permanently caching a failed initialization
      initPromise = null;
      return null;
    }

    try {
      url = new URL(url).origin;
    } catch {
      url = url.replace(/\/+$/, '');
    }

    configuredFlag = true;
    lastConfigIssue = null;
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

export function getSupabaseConfigIssue(): SupabaseConfigIssue {
  return lastConfigIssue;
}
