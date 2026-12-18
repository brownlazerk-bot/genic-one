import { Router, type Response } from 'express';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  expandCalendarEventsInRange,
  getSafeTimezone,
  isMissingProductivityTableError,
  type StoredCalendarEvent,
  type StoredTask,
} from '../services/productivityService.ts';
import {
  createCalendarEventSchema,
  updateCalendarEventSchema,
  uuidParamSchema,
} from '../validation/productivitySchema.ts';

const router = Router();
router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const userClient = createUserSupabaseClient(accessToken);

  const now = new Date();
  const defaultStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const defaultEnd = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000).toISOString();

  const rawStart = typeof req.query.start === 'string' ? req.query.start : defaultStart;
  const rawEnd = typeof req.query.end === 'string' ? req.query.end : defaultEnd;

  const rangeStartIso = !Number.isNaN(Date.parse(rawStart))
    ? new Date(rawStart).toISOString()
    : defaultStart;
  const rangeEndIso = !Number.isNaN(Date.parse(rawEnd))
    ? new Date(rawEnd).toISOString()
    : defaultEnd;

  try {
    const [profileRes, eventsRes] = await Promise.all([
      userClient.from('user_profiles').select('timezone').eq('id', user.id).maybeSingle(),
      userClient
        .from('calendar_events')
        .select('*')
        .eq('user_id', user.id)
        .or(`and(recurrence_rule.eq.none,end_at.gte.${rangeStartIso},start_at.lte.${rangeEndIso}),and(recurrence_rule.neq.none,start_at.lte.${rangeEndIso})`)
        .order('start_at', { ascending: true })
        .limit(200),
    ]);

    if (eventsRes.error) {
      if (isMissingProductivityTableError(eventsRes.error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Phase 4 productivity tables have not been created yet. Apply supabase/migrations/004_create_productivity_modules.sql.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to load calendar events.' });
      return;
    }

    const rawEvents = (eventsRes.data || []) as StoredCalendarEvent[];
    const linkedTaskIds = Array.from(
      new Set(
        rawEvents
          .map((e) => e.linked_task_id)
          .filter((id): id is string => typeof id === 'string')
      )
    );

    const taskMap = new Map<string, Pick<StoredTask, 'id' | 'title' | 'status' | 'priority'>>();
    if (linkedTaskIds.length > 0) {
      const { data: tasks } = await userClient
        .from('user_tasks')
        .select('id, title, status, priority')
        .eq('user_id', user.id)
        .in('id', linkedTaskIds);

      for (const t of tasks || []) {
        taskMap.set(t.id as string, t as Pick<StoredTask, 'id' | 'title' | 'status' | 'priority'>);
      }
    }

    const occurrences = expandCalendarEventsInRange(
      rawEvents,
      rangeStartIso,
      rangeEndIso,
      taskMap
    );

    res.json({
      events: occurrences,
      baseEvents: rawEvents,
      timezone: getSafeTimezone(profileRes.data?.timezone),
      rangeStart: rangeStartIso,
      rangeEnd: rangeEndIso,
    });
  } catch {
    res.status(500).json({ error: 'Unexpected error loading calendar events.' });
  }
});

router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const parsed = createCalendarEventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid calendar event payload.',
    });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);

    if (parsed.data.linked_task_id) {
      const { data: task } = await userClient
        .from('user_tasks')
        .select('id')
        .eq('id', parsed.data.linked_task_id)
        .eq('user_id', user.id)
        .maybeSingle();

      if (!task) {
        res.status(400).json({ error: 'Linked task was not found in your account.' });
        return;
      }
    }

    const { data: created, error } = await userClient
      .from('calendar_events')
      .insert({
        user_id: user.id,
        title: parsed.data.title,
        description: parsed.data.description,
        location: parsed.data.location,
        start_at: new Date(parsed.data.start_at).toISOString(),
        end_at: new Date(parsed.data.end_at).toISOString(),
        all_day: parsed.data.all_day,
        timezone: getSafeTimezone(parsed.data.timezone),
        recurrence_rule: parsed.data.recurrence_rule,
        recurrence_until: parsed.data.recurrence_until
          ? new Date(parsed.data.recurrence_until).toISOString()
          : null,
        linked_task_id: parsed.data.linked_task_id,
        reminder_minutes_before: parsed.data.reminder_minutes_before,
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
      res.status(400).json({ error: 'Unable to create calendar event.' });
      return;
    }

    res.status(201).json({ event: created });
  } catch {
    res.status(500).json({ error: 'Unexpected error creating calendar event.' });
  }
});

router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid event identifier.' });
    return;
  }

  const parsed = updateCalendarEventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid calendar event update.',
    });
    return;
  }

  if (Object.keys(parsed.data).length === 0) {
    res.status(400).json({ error: 'No fields provided for update.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: existing, error: fetchErr } = await userClient
      .from('calendar_events')
      .select('*')
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .maybeSingle();

    if (fetchErr || !existing) {
      res.status(404).json({ error: 'Calendar event not found.' });
      return;
    }

    if (parsed.data.linked_task_id) {
      const { data: task } = await userClient
        .from('user_tasks')
        .select('id')
        .eq('id', parsed.data.linked_task_id)
        .eq('user_id', user.id)
        .maybeSingle();

      if (!task) {
        res.status(400).json({ error: 'Linked task was not found in your account.' });
        return;
      }
    }

    const nextStart = parsed.data.start_at
      ? new Date(parsed.data.start_at).toISOString()
      : existing.start_at;
    const nextEnd = parsed.data.end_at
      ? new Date(parsed.data.end_at).toISOString()
      : existing.end_at;

    if (Date.parse(nextEnd) < Date.parse(nextStart)) {
      res.status(400).json({ error: 'End time must be after or equal to start time.' });
      return;
    }

    const updatePayload: Record<string, unknown> = {
      ...parsed.data,
      start_at: nextStart,
      end_at: nextEnd,
    };

    if (parsed.data.timezone) {
      updatePayload.timezone = getSafeTimezone(parsed.data.timezone);
    }
    if (parsed.data.recurrence_until !== undefined) {
      updatePayload.recurrence_until = parsed.data.recurrence_until
        ? new Date(parsed.data.recurrence_until).toISOString()
        : null;
    }

    const { data: updated, error } = await userClient
      .from('calendar_events')
      .update(updatePayload)
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (error || !updated) {
      res.status(400).json({ error: 'Unable to update calendar event.' });
      return;
    }

    res.json({ event: updated });
  } catch {
    res.status(500).json({ error: 'Unexpected error updating calendar event.' });
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid event identifier.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: deleted, error } = await userClient
      .from('calendar_events')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to delete calendar event.' });
      return;
    }

    if (!deleted) {
      res.status(404).json({ error: 'Calendar event not found.' });
      return;
    }

    res.json({ deletedId: deleted.id });
  } catch {
    res.status(500).json({ error: 'Unexpected error deleting calendar event.' });
  }
});

export default router;
