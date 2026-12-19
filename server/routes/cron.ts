import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { getServerConfig } from '../config/env.ts';
import { createAdminSupabaseClient } from '../lib/supabase.ts';
import { syncAllFinanceAutomationCron } from '../services/financeService.ts';
import { getSafeTimezone, syncAllDueNotificationsCron } from '../services/productivityService.ts';
import {
  isWebPushConfigured,
  mapNotificationKindToPushCategory,
  sendPushNotificationToUser,
} from '../services/pushService.ts';

const router = Router();

function safeTokenEquals(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

router.get('/reminders', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  const { cronSecret } = getServerConfig();

  if (!cronSecret) {
    res.status(503).json({
      error: 'CRON_SECRET is not configured on the server.',
    });
    return;
  }

  const authHeader = req.headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : '';

  if (!safeTokenEquals(cronSecret, bearerToken)) {
    res.status(401).json({ error: 'Unauthorized cron request.' });
    return;
  }

  const adminClient = createAdminSupabaseClient();
  if (!adminClient) {
    res.status(503).json({
      error: 'Supabase admin client is not configured.',
    });
    return;
  }

  try {
    const startedAtIso = new Date().toISOString();
    const [result, financeResult] = await Promise.all([
      syncAllDueNotificationsCron(adminClient),
      syncAllFinanceAutomationCron(adminClient),
    ]);

    let pushSummary = { attemptedUsers: 0, sent: 0, failed: 0, deactivated: 0 };
    if (
      isWebPushConfigured() &&
      (result.deliveredCount > 0 || financeResult.financeNotifications > 0)
    ) {
      const { data: recentRows } = await adminClient
        .from('user_notifications')
        .select('user_id, kind')
        .gte('delivered_at', startedAtIso)
        .limit(500);

      const perUser = new Map<string, { count: number; kinds: Set<string> }>();
      for (const row of recentRows || []) {
        const entry = perUser.get(row.user_id) || { count: 0, kinds: new Set<string>() };
        entry.count += 1;
        entry.kinds.add(String(row.kind || 'reminder'));
        perUser.set(row.user_id, entry);
      }

      const userIds = Array.from(perUser.keys());
      if (userIds.length > 0) {
        const { data: profiles } = await adminClient
          .from('user_profiles')
          .select('id, timezone')
          .in('id', userIds);
        const tzMap = new Map<string, string>();
        for (const p of profiles || []) {
          tzMap.set(p.id, getSafeTimezone(typeof p.timezone === 'string' ? p.timezone : null));
        }

        for (const [uid, info] of perUser.entries()) {
          pushSummary.attemptedUsers += 1;
          const primaryKind = Array.from(info.kinds)[0] || 'reminder';
          const category = mapNotificationKindToPushCategory(primaryKind);
          const delivery = await sendPushNotificationToUser(
            adminClient,
            uid,
            {
              title:
                info.count === 1
                  ? 'New GENIC notification'
                  : `${info.count} new GENIC notifications`,
              body: 'Open GENIC to review your scheduled reminders and updates.',
              url: '/app/notifications',
              tag: `genic-cron-${category}`,
              category,
            },
            { timezone: tzMap.get(uid) || 'UTC' }
          );
          pushSummary.sent += delivery.sent;
          pushSummary.failed += delivery.failed;
          pushSummary.deactivated += delivery.deactivated;
        }
      }
    }

    res.json({
      ok: true,
      ...result,
      finance: financeResult,
      push: pushSummary,
      ranAt: new Date().toISOString(),
    });
  } catch {
    res.status(500).json({ error: 'Cron reminder sweep failed.' });
  }
});

export default router;
