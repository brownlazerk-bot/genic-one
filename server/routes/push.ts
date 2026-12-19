import { Router, type Response } from 'express';
import { z } from 'zod';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  DEFAULT_PUSH_PREFERENCES,
  getPublicVapidKey,
  getUserPushPreferences,
  isMissingPushTableError,
  isValidPushEndpoint,
  isWebPushConfigured,
  sendPushNotificationToUser,
} from '../services/pushService.ts';
import { getSafeTimezone } from '../services/productivityService.ts';
import { uuidParamSchema } from '../validation/productivitySchema.ts';

const router = Router();
router.use(requireAuth);

// Lightweight in-memory rate limiter per authenticated user (prevents push spam / DB abuse)
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function checkUserRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateLimitBuckets.get(key);
  if (!entry || now >= entry.resetAt) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    // Prevent unbounded growth
    if (rateLimitBuckets.size > 2000) {
      for (const [k, v] of rateLimitBuckets.entries()) {
        if (now >= v.resetAt) rateLimitBuckets.delete(k);
      }
    }
    return true;
  }
  if (entry.count >= maxRequests) return false;
  entry.count += 1;
  return true;
}

const subscribeSchema = z.object({
  endpoint: z.string().trim().min(12).max(2048),
  keys: z.object({
    p256dh: z.string().trim().min(16).max(512),
    auth: z.string().trim().min(8).max(256),
  }),
  deviceLabel: z.string().trim().max(100).optional(),
});

const unsubscribeSchema = z.object({
  endpoint: z.string().trim().min(12).max(2048),
});

const hhmmSchema = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, 'Use HH:MM (24-hour) format.');

const preferencesSchema = z.object({
  push_enabled: z.boolean().optional(),
  quiet_hours_enabled: z.boolean().optional(),
  quiet_hours_start: hhmmSchema.optional(),
  quiet_hours_end: hhmmSchema.optional(),
  notify_tasks: z.boolean().optional(),
  notify_calendar: z.boolean().optional(),
  notify_reminders: z.boolean().optional(),
  notify_finance: z.boolean().optional(),
  notify_account: z.boolean().optional(),
});

function summarizeEndpointHost(endpoint: string): string {
  try {
    return new URL(endpoint).hostname;
  } catch {
    return 'unknown';
  }
}

router.get('/status', async (req: AuthenticatedRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const user = req.authUser!;
  const userClient = createUserSupabaseClient(req.accessToken!);
  const configured = isWebPushConfigured();
  const publicKey = getPublicVapidKey();

  try {
    const [prefsResult, subsResult] = await Promise.all([
      getUserPushPreferences(userClient, user.id),
      userClient
        .from('push_subscriptions')
        .select('id, endpoint, device_label, is_active, failure_count, last_error, last_sent_at, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    if (subsResult.error && isMissingPushTableError(subsResult.error)) {
      res.json({
        configured,
        publicKey,
        tablesReady: false,
        subscriptions: [],
        preferences: DEFAULT_PUSH_PREFERENCES,
      });
      return;
    }

    const subscriptions = (subsResult.data || []).map((row) => ({
      id: row.id,
      endpointHost: summarizeEndpointHost(row.endpoint),
      deviceLabel: row.device_label || 'Browser device',
      isActive: Boolean(row.is_active),
      failureCount: Number(row.failure_count || 0),
      lastError: row.last_error || null,
      lastSentAt: row.last_sent_at || null,
      createdAt: row.created_at,
    }));

    const { user_id: _uid, ...safePrefs } = prefsResult.preferences;
    res.json({
      configured,
      publicKey,
      tablesReady: prefsResult.tablesReady && !subsResult.error,
      subscriptions,
      preferences: safePrefs,
    });
  } catch {
    res.status(500).json({ error: 'Unable to load push notification settings.' });
  }
});

router.post('/subscribe', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  if (!checkUserRateLimit(`sub:${user.id}`, 15, 60_000)) {
    res.status(429).json({ error: 'Too many subscription requests. Please wait a minute.' });
    return;
  }

  const parsed = subscribeSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid push subscription payload.' });
    return;
  }

  if (!isValidPushEndpoint(parsed.data.endpoint)) {
    res.status(400).json({ error: 'Push subscription endpoint must use a valid public HTTPS URL.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  const userAgent =
    typeof req.headers['user-agent'] === 'string'
      ? req.headers['user-agent'].slice(0, 300)
      : null;

  try {
    const { data, error } = await userClient
      .from('push_subscriptions')
      .upsert(
        {
          user_id: user.id,
          endpoint: parsed.data.endpoint,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          user_agent: userAgent,
          device_label: parsed.data.deviceLabel || null,
          is_active: true,
          failure_count: 0,
          last_error: null,
        },
        { onConflict: 'user_id,endpoint' }
      )
      .select('id, endpoint, device_label, is_active, created_at')
      .single();

    if (error) {
      if (isMissingPushTableError(error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error: 'Push notification tables are not created yet. Apply supabase/migrations/009_create_push_notifications.sql.',
        });
        return;
      }
      res.status(400).json({ error: 'Unable to save push subscription.' });
      return;
    }

    res.status(201).json({
      subscription: {
        id: data.id,
        endpointHost: summarizeEndpointHost(data.endpoint),
        deviceLabel: data.device_label || 'Browser device',
        isActive: Boolean(data.is_active),
        createdAt: data.created_at,
      },
    });
  } catch {
    res.status(500).json({ error: 'Unexpected error saving push subscription.' });
  }
});

router.post('/unsubscribe', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = unsubscribeSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid unsubscribe payload.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { error } = await userClient
      .from('push_subscriptions')
      .delete()
      .eq('user_id', user.id)
      .eq('endpoint', parsed.data.endpoint);

    if (error) {
      if (isMissingPushTableError(error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error: 'Push notification tables are not created yet. Apply supabase/migrations/009_create_push_notifications.sql.',
        });
        return;
      }
      res.status(400).json({ error: 'Unable to remove push subscription.' });
      return;
    }

    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Unexpected error removing push subscription.' });
  }
});

router.delete('/subscriptions/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid subscription identifier.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data, error } = await userClient
      .from('push_subscriptions')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to revoke subscription.' });
      return;
    }

    if (!data) {
      res.status(404).json({ error: 'Subscription not found.' });
      return;
    }

    res.json({ deletedId: data.id });
  } catch {
    res.status(500).json({ error: 'Unexpected error revoking subscription.' });
  }
});

router.patch('/preferences', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = preferencesSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid push preferences payload.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const existing = await getUserPushPreferences(userClient, user.id);
    if (!existing.tablesReady) {
      res.status(503).json({
        code: 'MIGRATION_REQUIRED',
        error: 'Push notification tables are not created yet. Apply supabase/migrations/009_create_push_notifications.sql.',
      });
      return;
    }

    const nextRow = {
      user_id: user.id,
      push_enabled: parsed.data.push_enabled ?? existing.preferences.push_enabled,
      quiet_hours_enabled:
        parsed.data.quiet_hours_enabled ?? existing.preferences.quiet_hours_enabled,
      quiet_hours_start:
        parsed.data.quiet_hours_start ?? existing.preferences.quiet_hours_start,
      quiet_hours_end:
        parsed.data.quiet_hours_end ?? existing.preferences.quiet_hours_end,
      notify_tasks: parsed.data.notify_tasks ?? existing.preferences.notify_tasks,
      notify_calendar: parsed.data.notify_calendar ?? existing.preferences.notify_calendar,
      notify_reminders: parsed.data.notify_reminders ?? existing.preferences.notify_reminders,
      notify_finance: parsed.data.notify_finance ?? existing.preferences.notify_finance,
      notify_account: parsed.data.notify_account ?? existing.preferences.notify_account,
    };

    const { data, error } = await userClient
      .from('push_preferences')
      .upsert(nextRow, { onConflict: 'user_id' })
      .select('*')
      .single();

    if (error) {
      res.status(400).json({ error: 'Unable to update push preferences.' });
      return;
    }

    const { user_id: _uid, ...safePrefs } = data;
    res.json({ preferences: safePrefs });
  } catch {
    res.status(500).json({ error: 'Unexpected error updating push preferences.' });
  }
});

router.post('/test', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  if (!checkUserRateLimit(`test:${user.id}`, 5, 60_000)) {
    res.status(429).json({ error: 'Too many test notifications sent. Please wait a minute.' });
    return;
  }

  if (!isWebPushConfigured()) {
    res.status(503).json({
      configured: false,
      error: 'Web Push VAPID keys are not configured on the server yet.',
    });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data: profileRow } = await userClient
      .from('user_profiles')
      .select('timezone')
      .eq('id', user.id)
      .maybeSingle();
    const tz = getSafeTimezone(typeof profileRow?.timezone === 'string' ? profileRow.timezone : null);

    const result = await sendPushNotificationToUser(
      userClient,
      user.id,
      {
        title: 'GENIC Test Notification',
        body: 'Web Push is active on this device.',
        url: '/app/notifications',
        tag: 'genic-test-push',
        category: 'account',
        renotify: true,
      },
      { timezone: tz, bypassPreferences: true }
    );

    if (result.skippedReason === 'tables_missing') {
      res.status(503).json({
        code: 'MIGRATION_REQUIRED',
        error: 'Push notification tables are not created yet. Apply supabase/migrations/009_create_push_notifications.sql.',
      });
      return;
    }

    res.status(result.sent > 0 ? 200 : 200).json(result);
  } catch {
    res.status(500).json({ error: 'Unexpected error sending test notification.' });
  }
});

export default router;
