import 'dotenv/config';

export interface ServerConfig {
  port: number;
  appUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  geminiApiKey: string;
  geminiModel: string;
  cronSecret: string;
  youtubeApiKey: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
  isProduction: boolean;
}

function cleanEnv(raw: string | undefined): string {
  if (!raw) return '';
  return raw.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
}

function normalizeSupabaseUrl(raw: string): string {
  const trimmed = cleanEnv(raw);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.origin;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

export function getServerConfig(): ServerConfig {
  const rawUrl =
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.PUBLIC_SUPABASE_URL ||
    '';
  const rawAnonKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    '';
  const rawModel = cleanEnv(process.env.GEMINI_MODEL).replace(/^models\//i, '');
  const vercelProdUrl = cleanEnv(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  const rawAppUrl =
    cleanEnv(process.env.APP_URL) ||
    (vercelProdUrl ? `https://${vercelProdUrl}` : '');

  return {
    port: Number(process.env.PORT || 3000),
    appUrl: rawAppUrl,
    supabaseUrl: normalizeSupabaseUrl(rawUrl),
    supabaseAnonKey: cleanEnv(rawAnonKey),
    supabaseServiceRoleKey: cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY),
    geminiApiKey: cleanEnv(process.env.GEMINI_API_KEY),
    geminiModel: rawModel || 'gemini-3.5-flash-lite',
    cronSecret: cleanEnv(process.env.CRON_SECRET),
    youtubeApiKey: cleanEnv(process.env.YOUTUBE_API_KEY),
    vapidPublicKey: cleanEnv(process.env.VAPID_PUBLIC_KEY),
    vapidPrivateKey: cleanEnv(process.env.VAPID_PRIVATE_KEY),
    vapidSubject: cleanEnv(process.env.VAPID_SUBJECT),
    isProduction: process.env.NODE_ENV === 'production',
  };
}
