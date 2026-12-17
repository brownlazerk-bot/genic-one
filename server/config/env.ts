import 'dotenv/config';

export interface ServerConfig {
  port: number;
  appUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  geminiApiKey: string;
  geminiModel: string;
  isProduction: boolean;
}

function normalizeSupabaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.origin;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

export function getServerConfig(): ServerConfig {
  const rawUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const rawModel = (process.env.GEMINI_MODEL || '').trim();
  return {
    port: Number(process.env.PORT || 3000),
    appUrl: (process.env.APP_URL || '').trim(),
    supabaseUrl: normalizeSupabaseUrl(rawUrl),
    supabaseAnonKey: (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim(),
    supabaseServiceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    geminiModel: rawModel || 'gemini-4-hydrogen',
    isProduction: process.env.NODE_ENV === 'production',
  };
}
