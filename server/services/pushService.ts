import { sendNotification, setVapidDetails } from 'web-push';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getServerConfig } from '../config/env.ts';

export type PushNotificationCategory =
  | 'tasks'
  | 'calendar'
  | 'reminders'
  | 'finance'
  | 'account';

export interface PushPreferencesRow {
  user_id: string;
  push_enabled: boolean;
  quiet_hours_enabled: boolean;
  quiet_hours_start: string;
  quiet_hours_end: string;
  notify_tasks: boolean;
  notify_calendar: boolean;
  notify_reminders: boolean;
  notify_finance: boolean;
  notify_account: boolean;
  updated_at?: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  category?: PushNotificationCategory;
  renotify?: boolean;
}

export interface PushDeliverySummary {
  configured: boolean;
  attempted: number;
  sent: number;
  failed: number;
  deactivated: number;
  skippedReason:
    | null
    | 'not_configured'
    | 'tables_missing'
    | 'disabled_by_user'
    | 'category_disabled'
    | 'quiet_hours'
    | 'no_subscriptions';
  errors: string[];
}

export const DEFAULT_PUSH_PREFERENCES: Omit<PushPreferencesRow, 'user_id'> = {
  push_enabled: true,
  quiet_hours_enabled: false,
  quiet_hours_start: '22:00',
  quiet_hours_end: '07:00',
  notify_tasks: true,
  notify_calendar: true,
  notify_reminders: true,
  notify_finance: true,
  notify_account: true,
};

let lastConfiguredVapidSignature = '';

function isValidVapidSubject(subject: string): boolean {
  if (!subject) return false;
  if (subject.startsWith('mailto:')) {
    const email = subject.slice('mailto:'.length).trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }
  try {
    const parsed = new URL(subject);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isWebPushConfigured(): boolean {
  const { vapidPublicKey, vapidPrivateKey, vapidSubject } = getServerConfig();
  return Boolean(
    vapidPublicKey &&
      vapidPublicKey.length >= 40 &&
      vapidPrivateKey &&
      vapidPrivateKey.length >= 20 &&
      isValidVapidSubject(vapidSubject)
  );
}

export function getPublicVapidKey(): string | null {
  if (!isWebPushConfigured()) return null;
  return getServerConfig().vapidPublicKey;
}

function ensureVapidDetails(): boolean {
  if (!isWebPushConfigured()) return false;
  const { vapidPublicKey, vapidPrivateKey, vapidSubject } = getServerConfig();
  const sig = `${vapidSubject}|${vapidPublicKey}|${vapidPrivateKey.slice(0, 6)}`;
  if (sig !== lastConfiguredVapidSignature) {
    setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
    lastConfiguredVapidSignature = sig;
  }
  return true;
}

export function isMissingPushTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    Boolean(error.message && /push_(subscriptions|preferences)/i.test(error.message) && /not found|does not exist/i.test(error.message))
  );
}

const PRIVATE_OR_LOCAL_IPV4_RE =
  /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;

/**
 * Validates that a Web Push subscription endpoint is strictly HTTPS
 * and does not target loopback, private, link-local, or cloud metadata hosts (SSRF protection).
 */
export function isValidPushEndpoint(rawEndpoint: string): boolean {
  if (typeof rawEndpoint !== 'string') return false;
  const trimmed = rawEndpoint.trim();
  if (trimmed.length < 12 || trimmed.length > 2048) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname) return false;

  // Reject localhost, .local, .internal, raw IPv6 loopback/private, and metadata hosts
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal' ||
    hostname === '[::1]' ||
    hostname === '::1' ||
    hostname.startsWith('[fc') ||
    hostname.startsWith('[fd') ||
    hostname.startsWith('[fe80:') ||
    hostname.includes('::ffff:127.') ||
    hostname.includes('::ffff:169.254.')
  ) {
    return false;
  }

  // Reject private/loopback/link-local IPv4 literals
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
    if (PRIVATE_OR_LOCAL_IPV4_RE.test(hostname)) return false;
    return false; // Real browser push services always use DNS hostnames over HTTPS
  }

  // Require at least one dot in hostname
  if (!hostname.includes('.')) return false;

  return true;
}

export function sanitizePushUrl(rawUrl: string | undefined): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '/app/notifications';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed.slice(0, 200);
  }
  return '/app/notifications';
}

function parseHHMMToMinutes(value: string): number | null {
  const match = /^([01][0-9]|2[0-3]):([0-5][0-9])$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function getLocalMinutesOfDay(date: Date, timezone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'UTC',
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(date);
    const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    const minuteRaw = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const hour = hourRaw === 24 ? 0 : hourRaw;
    return hour * 60 + minuteRaw;
  } catch {
    return date.getUTCHours() * 60 + date.getUTCMinutes();
  }
}

/**
 * Checks whether a timestamp falls inside a user's quiet hours window.
 * Supports overnight ranges such as 22:00 -> 07:00.
 */
export function isInQuietHours(
  now: Date,
  timezone: string,
  startHHMM: string,
  endHHMM: string
): boolean {
  const start = parseHHMMToMinutes(startHHMM);
  const end = parseHHMMToMinutes(endHHMM);
  if (start === null || end === null || start === end) return false;

  const current = getLocalMinutesOfDay(now, timezone);
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight wrap (e.g. 22:00 -> 07:00)
  return current >= start || current < end;
}

export function mapNotificationKindToPushCategory(kind: string): PushNotificationCategory {
  if (kind === 'task_reminder') return 'tasks';
  if (kind === 'event_reminder') return 'calendar';
  if (kind === 'finance_bill' || kind === 'budget_alert' || kind === 'debt_reminder') {
    return 'finance';
  }
  if (kind === 'account') return 'account';
  return 'reminders';
}

function isCategoryEnabled(prefs: Omit<PushPreferencesRow, 'user_id'>, category: PushNotificationCategory): boolean {
  switch (category) {
    case 'tasks':
      return prefs.notify_tasks;
    case 'calendar':
      return prefs.notify_calendar;
    case 'finance':
      return prefs.notify_finance;
    case 'account':
      return prefs.notify_account;
    case 'reminders':
    default:
      return prefs.notify_reminders;
  }
}

export async function getUserPushPreferences(
  client: SupabaseClient,
  userId: string
): Promise<{ preferences: PushPreferencesRow; tablesReady: boolean }> {
  const { data, error } = await client
    .from('push_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    if (isMissingPushTableError(error)) {
      return {
        preferences: { user_id: userId, ...DEFAULT_PUSH_PREFERENCES },
        tablesReady: false,
      };
    }
    return {
      preferences: { user_id: userId, ...DEFAULT_PUSH_PREFERENCES },
      tablesReady: true,
    };
  }

  return {
    preferences: data
      ? (data as PushPreferencesRow)
      : { user_id: userId, ...DEFAULT_PUSH_PREFERENCES },
    tablesReady: true,
  };
}

function sanitizeProviderError(err: unknown): string {
  if (!err || typeof err !== 'object') return 'Push delivery failed.';
  const statusCode = (err as { statusCode?: number }).statusCode;
  if (typeof statusCode === 'number') {
    if (statusCode === 404 || statusCode === 410) {
      return `Subscription expired (${statusCode}).`;
    }
    if (statusCode === 401 || statusCode === 403) {
      return `Push provider rejected VAPID credentials (${statusCode}).`;
    }
    if (statusCode === 429) {
      return 'Push provider rate-limited this request (429).';
    }
    return `Push provider returned HTTP ${statusCode}.`;
  }
  return 'Network or provider error while delivering push notification.';
}

export async function sendPushNotificationToUser(
  client: SupabaseClient,
  userId: string,
  payload: PushPayload,
  options?: {
    timezone?: string;
    bypassPreferences?: boolean;
  }
): Promise<PushDeliverySummary> {
  const base: PushDeliverySummary = {
    configured: isWebPushConfigured(),
    attempted: 0,
    sent: 0,
    failed: 0,
    deactivated: 0,
    skippedReason: null,
    errors: [],
  };

  if (!base.configured || !ensureVapidDetails()) {
    return { ...base, configured: false, skippedReason: 'not_configured' };
  }

  const category: PushNotificationCategory = payload.category || 'reminders';

  if (!options?.bypassPreferences) {
    const { preferences, tablesReady } = await getUserPushPreferences(client, userId);
    if (!tablesReady) {
      return { ...base, skippedReason: 'tables_missing' };
    }
    if (!preferences.push_enabled) {
      return { ...base, skippedReason: 'disabled_by_user' };
    }
    if (!isCategoryEnabled(preferences, category)) {
      return { ...base, skippedReason: 'category_disabled' };
    }
    if (
      preferences.quiet_hours_enabled &&
      isInQuietHours(
        new Date(),
        options?.timezone || 'UTC',
        preferences.quiet_hours_start,
        preferences.quiet_hours_end
      )
    ) {
      return { ...base, skippedReason: 'quiet_hours' };
    }
  }

  const { data: subs, error: subsErr } = await client
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, failure_count')
    .eq('user_id', userId)
    .eq('is_active', true)
    .limit(20);

  if (subsErr) {
    return {
      ...base,
      skippedReason: isMissingPushTableError(subsErr) ? 'tables_missing' : 'no_subscriptions',
    };
  }

  if (!subs || subs.length === 0) {
    return { ...base, skippedReason: 'no_subscriptions' };
  }

  const bodyJson = JSON.stringify({
    title: payload.title.slice(0, 120),
    body: payload.body.slice(0, 280),
    url: sanitizePushUrl(payload.url),
    tag: (payload.tag || `genic-${category}`).slice(0, 64),
    category,
    renotify: Boolean(payload.renotify),
  });

  const errors: string[] = [];
  let attempted = 0;
  let sent = 0;
  let failed = 0;
  let deactivated = 0;

  for (const sub of subs) {
    if (!isValidPushEndpoint(sub.endpoint)) {
      await client
        .from('push_subscriptions')
        .update({
          is_active: false,
          last_error: 'Subscription endpoint failed safety validation.',
        })
        .eq('id', sub.id)
        .eq('user_id', userId);
      deactivated += 1;
      continue;
    }

    attempted += 1;
    try {
      await sendNotification(
        {
          endpoint: sub.endpoint,
          keys: {
            p256dh: sub.p256dh,
            auth: sub.auth,
          },
        },
        bodyJson,
        { TTL: 3600 }
      );
      sent += 1;
      await client
        .from('push_subscriptions')
        .update({
          failure_count: 0,
          last_error: null,
          last_sent_at: new Date().toISOString(),
        })
        .eq('id', sub.id)
        .eq('user_id', userId);
    } catch (err) {
      failed += 1;
      const statusCode =
        err && typeof err === 'object' ? (err as { statusCode?: number }).statusCode : undefined;
      const reason = sanitizeProviderError(err);
      errors.push(reason);

      if (statusCode === 404 || statusCode === 410) {
        // Expired or unsubscribed at the push service — remove/deactivate
        await client
          .from('push_subscriptions')
          .delete()
          .eq('id', sub.id)
          .eq('user_id', userId);
        deactivated += 1;
      } else {
        const nextCount = Number(sub.failure_count || 0) + 1;
        await client
          .from('push_subscriptions')
          .update({
            failure_count: nextCount,
            last_error: reason.slice(0, 300),
            is_active: nextCount < 5,
          })
          .eq('id', sub.id)
          .eq('user_id', userId);
        if (nextCount >= 5) {
          deactivated += 1;
        }
      }
    }
  }

  return {
    configured: true,
    attempted,
    sent,
    failed,
    deactivated,
    skippedReason: null,
    errors: errors.slice(0, 3),
  };
}
