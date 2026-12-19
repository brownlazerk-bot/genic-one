import { Router, type Response } from 'express';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { syncFinanceNotificationsForUser } from '../services/financeService.ts';
import {
  getSafeTimezone,
  isMissingProductivityTableError,
  syncDueNotificationsForUser,
} from '../services/productivityService.ts';
import {
  mapNotificationKindToPushCategory,
  sendPushNotificationToUser,
} from '../services/pushService.ts';
import {
  markNotificationReadSchema,
  uuidParamSchema,
} from '../validation/productivitySchema.ts';

const router = Router();
router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const userClient = createUserSupabaseClient(accessToken);

  const filterParam = typeof req.query.filter === 'string' ? req.query.filter : 'all';

  try {
    const { data: profileRow } = await userClient
      .from('user_profiles')
      .select('timezone')
      .eq('id', user.id)
      .maybeSingle();
    const tz = getSafeTimezone(typeof profileRow?.timezone === 'string' ? profileRow.timezone : null);

    const [syncResult, finSyncResult] = await Promise.all([
      syncDueNotificationsForUser(userClient, user.id),
      syncFinanceNotificationsForUser(userClient, user.id, tz),
    ]);

    const [listRes, unreadCountRes] = await Promise.all([
      (() => {
        let q = userClient
          .from('user_notifications')
          .select('*')
          .eq('user_id', user.id)
          .order('delivered_at', { ascending: false })
          .limit(100);

        if (filterParam === 'unread') {
          q = q.eq('is_read', false);
        } else if (filterParam === 'finance') {
          q = q.in('kind', ['finance_bill', 'budget_alert', 'debt_reminder']);
        } else if (
          filterParam === 'task_reminder' ||
          filterParam === 'event_reminder' ||
          filterParam === 'reminder' ||
          filterParam === 'finance_bill' ||
          filterParam === 'budget_alert' ||
          filterParam === 'debt_reminder'
        ) {
          q = q.eq('kind', filterParam);
        }
        return q;
      })(),
      userClient
        .from('user_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false),
    ]);

    if (listRes.error) {
      if (isMissingProductivityTableError(listRes.error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Phase 4 productivity tables have not been created yet. Apply supabase/migrations/004_create_productivity_modules.sql.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to load notifications.' });
      return;
    }

    res.json({
      notifications: listRes.data || [],
      unreadCount: unreadCountRes.count ?? 0,
      newlyDelivered: syncResult.deliveredCount + finSyncResult.deliveredCount,
    });
  } catch {
    res.status(500).json({ error: 'Unexpected error loading notifications.' });
  }
});

router.post('/sync', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const userClient = createUserSupabaseClient(accessToken);

  try {
    const { data: profileRow } = await userClient
      .from('user_profiles')
      .select('timezone')
      .eq('id', user.id)
      .maybeSingle();
    const tz = getSafeTimezone(typeof profileRow?.timezone === 'string' ? profileRow.timezone : null);

    const [syncResult, finSyncResult] = await Promise.all([
      syncDueNotificationsForUser(userClient, user.id),
      syncFinanceNotificationsForUser(userClient, user.id, tz),
    ]);
    const { count, error } = await userClient
      .from('user_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('is_read', false);

    if (error && isMissingProductivityTableError(error)) {
      res.status(503).json({
        code: 'MIGRATION_REQUIRED',
        error:
          'Phase 4 productivity tables have not been created yet. Apply supabase/migrations/004_create_productivity_modules.sql.',
      });
      return;
    }

    const newlyDelivered = syncResult.deliveredCount + finSyncResult.deliveredCount;
    if (newlyDelivered > 0) {
      // Best-effort real Web Push delivery; never blocks in-app notifications.
      // Use privacy-safe summary copy so lock-screen previews avoid exposing financial amounts.
      const hasFinance = finSyncResult.deliveredCount > 0;
      const category = hasFinance && syncResult.deliveredCount === 0
        ? 'finance'
        : mapNotificationKindToPushCategory('reminder');
      sendPushNotificationToUser(
        userClient,
        user.id,
        {
          title: newlyDelivered === 1 ? 'New GENIC reminder' : `${newlyDelivered} new GENIC notifications`,
          body: hasFinance
            ? 'Open GENIC to review your upcoming reminders and alerts.'
            : 'Open GENIC to view your scheduled notification.',
          url: '/app/notifications',
          tag: `genic-sync-${category}`,
          category,
        },
        { timezone: tz }
      ).catch(() => {});
    }

    res.json({
      unreadCount: count ?? 0,
      newlyDelivered,
    });
  } catch {
    res.status(500).json({ error: 'Unexpected error syncing notifications.' });
  }
});

router.post('/read-all', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { error } = await userClient
      .from('user_notifications')
      .update({
        is_read: true,
        read_at: new Date().toISOString(),
      })
      .eq('user_id', user.id)
      .eq('is_read', false);

    if (error) {
      res.status(400).json({ error: 'Unable to mark notifications as read.' });
      return;
    }

    res.json({ unreadCount: 0 });
  } catch {
    res.status(500).json({ error: 'Unexpected error updating notifications.' });
  }
});

router.patch('/:id/read', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid notification identifier.' });
    return;
  }

  const parsed = markNotificationReadSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid read status payload.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: updated, error } = await userClient
      .from('user_notifications')
      .update({
        is_read: parsed.data.is_read,
        read_at: parsed.data.is_read ? new Date().toISOString() : null,
      })
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to update notification.' });
      return;
    }

    if (!updated) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }

    res.json({ notification: updated });
  } catch {
    res.status(500).json({ error: 'Unexpected error updating notification.' });
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid notification identifier.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: deleted, error } = await userClient
      .from('user_notifications')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to delete notification.' });
      return;
    }

    if (!deleted) {
      res.status(404).json({ error: 'Notification not found.' });
      return;
    }

    res.json({ deletedId: deleted.id });
  } catch {
    res.status(500).json({ error: 'Unexpected error deleting notification.' });
  }
});

export default router;
