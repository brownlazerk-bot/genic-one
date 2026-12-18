import { Router, type Response } from 'express';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  getSafeTimezone,
  isMissingProductivityTableError,
  syncDueNotificationsForUser,
} from '../services/productivityService.ts';
import {
  createReminderSchema,
  snoozeReminderSchema,
  updateReminderSchema,
  uuidParamSchema,
} from '../validation/productivitySchema.ts';

const router = Router();
router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const userClient = createUserSupabaseClient(accessToken);

  try {
    // Sync due reminders before listing so states and notification center stay current
    await syncDueNotificationsForUser(userClient, user.id);

    const statusParam = typeof req.query.status === 'string' ? req.query.status : 'all';
    let query = userClient
      .from('user_reminders')
      .select('*')
      .eq('user_id', user.id)
      .order('remind_at', { ascending: true })
      .limit(150);

    if (
      statusParam === 'pending' ||
      statusParam === 'snoozed' ||
      statusParam === 'delivered' ||
      statusParam === 'completed'
    ) {
      query = query.eq('status', statusParam);
    }

    const { data, error } = await query;

    if (error) {
      if (isMissingProductivityTableError(error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Phase 4 productivity tables have not been created yet. Apply supabase/migrations/004_create_productivity_modules.sql.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to load reminders.' });
      return;
    }

    res.json({ reminders: data || [] });
  } catch {
    res.status(500).json({ error: 'Unexpected error loading reminders.' });
  }
});

router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const parsed = createReminderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid reminder payload.',
    });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);

    if (parsed.data.task_id) {
      const { data: task } = await userClient
        .from('user_tasks')
        .select('id')
        .eq('id', parsed.data.task_id)
        .eq('user_id', user.id)
        .maybeSingle();

      if (!task) {
        res.status(400).json({ error: 'Linked task was not found in your account.' });
        return;
      }
    }

    if (parsed.data.event_id) {
      const { data: event } = await userClient
        .from('calendar_events')
        .select('id')
        .eq('id', parsed.data.event_id)
        .eq('user_id', user.id)
        .maybeSingle();

      if (!event) {
        res.status(400).json({ error: 'Linked event was not found in your account.' });
        return;
      }
    }

    const { data: created, error } = await userClient
      .from('user_reminders')
      .insert({
        user_id: user.id,
        title: parsed.data.title,
        notes: parsed.data.notes,
        remind_at: new Date(parsed.data.remind_at).toISOString(),
        timezone: getSafeTimezone(parsed.data.timezone),
        repeat_interval: parsed.data.repeat_interval,
        status: 'pending',
        task_id: parsed.data.task_id,
        event_id: parsed.data.event_id,
        offset_minutes_before: parsed.data.offset_minutes_before,
      })
      .select('*')
      .single();

    if (error || !created) {
      if (isMissingProductivityTableError(error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Phase 4 productivity tables have not been created yet. Apply supabase/migrations/004_create_productivity_modules.sql.',
        });
        return;
      }
      res.status(400).json({ error: 'Unable to create reminder.' });
      return;
    }

    res.status(201).json({ reminder: created });
  } catch {
    res.status(500).json({ error: 'Unexpected error creating reminder.' });
  }
});

router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid reminder identifier.' });
    return;
  }

  const parsed = updateReminderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid reminder update.',
    });
    return;
  }

  if (Object.keys(parsed.data).length === 0) {
    res.status(400).json({ error: 'No fields provided for update.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const updatePayload: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.remind_at) {
      updatePayload.remind_at = new Date(parsed.data.remind_at).toISOString();
      if (!parsed.data.status) {
        updatePayload.status = 'pending';
        updatePayload.snoozed_until = null;
      }
    }
    if (parsed.data.timezone) {
      updatePayload.timezone = getSafeTimezone(parsed.data.timezone);
    }
    if (parsed.data.status === 'completed') {
      updatePayload.completed_at = new Date().toISOString();
    }

    const { data: updated, error } = await userClient
      .from('user_reminders')
      .update(updatePayload)
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to update reminder.' });
      return;
    }

    if (!updated) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }

    res.json({ reminder: updated });
  } catch {
    res.status(500).json({ error: 'Unexpected error updating reminder.' });
  }
});

router.post('/:id/snooze', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid reminder identifier.' });
    return;
  }

  const parsed = snoozeReminderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid snooze request.',
    });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const targetIso = parsed.data.until
      ? new Date(parsed.data.until).toISOString()
      : new Date(Date.now() + (parsed.data.minutes || 15) * 60 * 1000).toISOString();

    const { data: updated, error } = await userClient
      .from('user_reminders')
      .update({
        status: 'snoozed',
        snoozed_until: targetIso,
        remind_at: targetIso,
      })
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to snooze reminder.' });
      return;
    }

    if (!updated) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }

    res.json({ reminder: updated });
  } catch {
    res.status(500).json({ error: 'Unexpected error snoozing reminder.' });
  }
});

router.post('/:id/complete', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid reminder identifier.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: updated, error } = await userClient
      .from('user_reminders')
      .update({
        status: 'completed',
        completed_at: new Date().toISOString(),
        snoozed_until: null,
      })
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to complete reminder.' });
      return;
    }

    if (!updated) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }

    res.json({ reminder: updated });
  } catch {
    res.status(500).json({ error: 'Unexpected error completing reminder.' });
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid reminder identifier.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: deleted, error } = await userClient
      .from('user_reminders')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to delete reminder.' });
      return;
    }

    if (!deleted) {
      res.status(404).json({ error: 'Reminder not found.' });
      return;
    }

    res.json({ deletedId: deleted.id });
  } catch {
    res.status(500).json({ error: 'Unexpected error deleting reminder.' });
  }
});

export default router;
