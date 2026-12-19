import type { SupabaseClient } from '@supabase/supabase-js';

export type ActivityModule =
  | 'assistant'
  | 'memory'
  | 'tasks'
  | 'calendar'
  | 'reminders'
  | 'notifications'
  | 'finance'
  | 'savings_goals'
  | 'music'
  | 'browser'
  | 'goals';

export interface ActivityPreferencesRecord {
  user_id: string;
  logging_enabled: boolean;
  retention_days: number;
  excluded_modules: ActivityModule[];
  created_at: string;
  updated_at: string;
}

export interface ActivityLogRecord {
  id: string;
  user_id: string;
  module: ActivityModule;
  event_type: string;
  description: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|passcode|secret|token|api.?key|authorization|auth|cookie|credential|card|cvv|cvc|iban|account.?number|balance|amount|salary|income|expense|debt|content|message|body|prompt|reply|transcript|html|email|phone|ssn|otp|pin)/i;

const SECRET_VALUE_PATTERN =
  /(genic_ext_[A-Za-z0-9_-]+|AIza[0-9A-Za-z_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}|Bearer\s+[A-Za-z0-9._-]{12,}|sk-[A-Za-z0-9_-]{16,})/gi;

export function isMissingActivityTableError(error: { code?: string } | null): boolean {
  return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01'));
}

/**
 * Strips any key that could hold credentials, tokens, private message text,
 * or sensitive financial numbers before persisting activity metadata.
 */
export function sanitizeActivityMetadata(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const out: Record<string, unknown> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 12);
  for (const [key, value] of entries) {
    if (!/^[a-zA-Z0-9_]{1,40}$/.test(key)) continue;
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;

    if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
      out[key] = value;
    } else if (typeof value === 'string') {
      const cleaned = value.replace(SECRET_VALUE_PATTERN, '[redacted]').trim().slice(0, 120);
      if (cleaned) out[key] = cleaned;
    } else if (Array.isArray(value)) {
      const safeArr = value
        .slice(0, 6)
        .filter((v): v is string | number | boolean =>
          typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
        )
        .map((v) => (typeof v === 'string' ? v.replace(SECRET_VALUE_PATTERN, '[redacted]').slice(0, 60) : v));
      if (safeArr.length > 0) out[key] = safeArr;
    }
  }
  return out;
}

export function sanitizeActivityDescription(raw: string): string {
  return raw
    .replace(SECRET_VALUE_PATTERN, '[redacted]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 400);
}

export async function ensureActivityPreferences(
  userClient: SupabaseClient,
  userId: string
): Promise<ActivityPreferencesRecord> {
  const { data: existing, error: selErr } = await userClient
    .from('activity_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (selErr) throw selErr;
  if (existing) return existing as ActivityPreferencesRecord;

  const { data: inserted, error: insErr } = await userClient
    .from('activity_preferences')
    .insert({ user_id: userId })
    .select('*')
    .single();
  if (insErr) throw insErr;
  return inserted as ActivityPreferencesRecord;
}

/**
 * Best-effort backend activity logger. Respects user preferences and never throws
 * into the primary user request flow if migration 008 is pending or logging is disabled.
 */
export async function recordActivityEvent(params: {
  userClient: SupabaseClient;
  userId: string;
  module: ActivityModule;
  eventType: string;
  description: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    const { data: prefs, error: prefsErr } = await params.userClient
      .from('activity_preferences')
      .select('logging_enabled, excluded_modules')
      .eq('user_id', params.userId)
      .maybeSingle();

    if (prefsErr) {
      if (isMissingActivityTableError(prefsErr)) return;
    }
    if (prefs && prefs.logging_enabled === false) return;
    if (
      prefs &&
      Array.isArray(prefs.excluded_modules) &&
      prefs.excluded_modules.includes(params.module)
    ) {
      return;
    }

    const safeDesc = sanitizeActivityDescription(params.description);
    if (!safeDesc) return;

    const safeType = params.eventType
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_.:-]/g, '_')
      .slice(0, 80);
    if (!safeType) return;

    await params.userClient.from('user_activity_logs').insert({
      user_id: params.userId,
      module: params.module,
      event_type: safeType,
      description: safeDesc,
      metadata: sanitizeActivityMetadata(params.metadata),
    });
  } catch {
    // Non-blocking audit logging must never break primary application operations
  }
}

export async function listUserActivityLogs(params: {
  userClient: SupabaseClient;
  userId: string;
  module?: ActivityModule;
  eventType?: string;
  fromIso?: string;
  toIso?: string;
  page?: number;
  limit?: number;
}): Promise<{
  items: ActivityLogRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 25));
  const offset = (page - 1) * limit;

  let query = params.userClient
    .from('user_activity_logs')
    .select('*', { count: 'exact' })
    .eq('user_id', params.userId)
    .order('created_at', { ascending: false });

  if (params.module) {
    query = query.eq('module', params.module);
  }
  if (params.eventType) {
    query = query.eq('event_type', params.eventType);
  }
  if (params.fromIso) {
    query = query.gte('created_at', params.fromIso);
  }
  if (params.toIso) {
    query = query.lte('created_at', params.toIso);
  }

  const { data, error, count } = await query.range(offset, offset + limit - 1);
  if (error) throw error;

  const total = count ?? 0;
  return {
    items: (data || []) as ActivityLogRecord[],
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export async function getUserActivitySummary(params: {
  userClient: SupabaseClient;
  userId: string;
  days?: number;
}): Promise<{
  windowDays: number;
  totalEvents: number;
  byModule: Array<{ module: string; count: number }>;
  byEventType: Array<{ event_type: string; count: number }>;
  recentHighlights: ActivityLogRecord[];
}> {
  const windowDays = Math.min(365, Math.max(1, params.days ?? 30));
  const sinceIso = new Date(Date.now() - windowDays * 86_400_000).toISOString();

  const { data, error } = await params.userClient
    .from('user_activity_logs')
    .select('*')
    .eq('user_id', params.userId)
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw error;

  const rows = (data || []) as ActivityLogRecord[];
  const moduleCounts = new Map<string, number>();
  const typeCounts = new Map<string, number>();

  for (const row of rows) {
    moduleCounts.set(row.module, (moduleCounts.get(row.module) || 0) + 1);
    typeCounts.set(row.event_type, (typeCounts.get(row.event_type) || 0) + 1);
  }

  return {
    windowDays,
    totalEvents: rows.length,
    byModule: Array.from(moduleCounts.entries())
      .map(([module, count]) => ({ module, count }))
      .sort((a, b) => b.count - a.count),
    byEventType: Array.from(typeCounts.entries())
      .map(([event_type, count]) => ({ event_type, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12),
    recentHighlights: rows.slice(0, 5),
  };
}

export async function purgeUserActivityLogs(params: {
  userClient: SupabaseClient;
  userId: string;
  mode: 'expired' | 'older_than_days' | 'all';
  days?: number;
}): Promise<{ deletedCount: number; cutoffIso: string | null }> {
  if (params.mode === 'all') {
    const { data, error } = await params.userClient
      .from('user_activity_logs')
      .delete()
      .eq('user_id', params.userId)
      .select('id');
    if (error) throw error;
    return { deletedCount: (data || []).length, cutoffIso: null };
  }

  let retentionDays = params.days ?? 90;
  if (params.mode === 'expired') {
    const prefs = await ensureActivityPreferences(params.userClient, params.userId);
    retentionDays = prefs.retention_days;
  }

  const cutoffIso = new Date(Date.now() - retentionDays * 86_400_000).toISOString();
  const { data, error } = await params.userClient
    .from('user_activity_logs')
    .delete()
    .eq('user_id', params.userId)
    .lt('created_at', cutoffIso)
    .select('id');
  if (error) throw error;

  return { deletedCount: (data || []).length, cutoffIso };
}
