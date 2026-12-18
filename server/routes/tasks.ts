import { Router, type Response } from 'express';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  advanceIsoDateByRecurrence,
  getSafeTimezone,
  getUserDayBounds,
  isMissingProductivityTableError,
  type StoredTask,
} from '../services/productivityService.ts';
import {
  createTaskSchema,
  updateTaskSchema,
  uuidParamSchema,
} from '../validation/productivitySchema.ts';

const router = Router();
router.use(requireAuth);

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const userClient = createUserSupabaseClient(accessToken);

  const statusParam = typeof req.query.status === 'string' ? req.query.status : 'all';
  const priorityParam = typeof req.query.priority === 'string' ? req.query.priority : 'all';
  const categoryParam = typeof req.query.category === 'string' ? req.query.category : 'all';
  const bucketParam = typeof req.query.bucket === 'string' ? req.query.bucket : 'all';
  const searchParam = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const dateParam = typeof req.query.date === 'string' ? req.query.date.trim() : '';

  try {
    const [profileRes, tasksRes] = await Promise.all([
      userClient
        .from('user_profiles')
        .select('timezone')
        .eq('id', user.id)
        .maybeSingle(),
      (() => {
        let q = userClient
          .from('user_tasks')
          .select('*')
          .eq('user_id', user.id)
          .order('due_at', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: false })
          .limit(200);

        if (statusParam === 'pending' || statusParam === 'completed' || statusParam === 'archived') {
          q = q.eq('status', statusParam);
        }
        if (
          priorityParam === 'low' ||
          priorityParam === 'medium' ||
          priorityParam === 'high' ||
          priorityParam === 'urgent'
        ) {
          q = q.eq('priority', priorityParam);
        }
        if (categoryParam && categoryParam !== 'all') {
          q = q.eq('category', categoryParam);
        }
        return q;
      })(),
    ]);

    if (tasksRes.error) {
      if (isMissingProductivityTableError(tasksRes.error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Phase 4 productivity tables have not been created yet. Apply supabase/migrations/004_create_productivity_modules.sql.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to load tasks.' });
      return;
    }

    const timezone = getSafeTimezone(profileRes.data?.timezone);
    const { startOfDayIso, endOfDayIso } = getUserDayBounds(timezone);
    const nowMs = Date.now();
    const startMs = Date.parse(startOfDayIso);
    const endMs = Date.parse(endOfDayIso);

    const allTasks = (tasksRes.data || []) as StoredTask[];
    const categories = Array.from(new Set(allTasks.map((t) => t.category))).sort();

    const counts = {
      pending: 0,
      overdue: 0,
      today: 0,
      upcoming: 0,
      completed: 0,
      archived: 0,
    };

    for (const task of allTasks) {
      if (task.status === 'completed') counts.completed += 1;
      else if (task.status === 'archived') counts.archived += 1;
      else {
        counts.pending += 1;
        if (task.due_at) {
          const dueMs = Date.parse(task.due_at);
          if (dueMs < nowMs) counts.overdue += 1;
          if (dueMs >= startMs && dueMs <= endMs) counts.today += 1;
          else if (dueMs >= nowMs) counts.upcoming += 1;
        }
      }
    }

    const filtered = allTasks.filter((task) => {
      if (bucketParam === 'overdue') {
        if (task.status !== 'pending' || !task.due_at || Date.parse(task.due_at) >= nowMs) {
          return false;
        }
      } else if (bucketParam === 'today') {
        if (task.status !== 'pending' || !task.due_at) return false;
        const d = Date.parse(task.due_at);
        if (d < startMs || d > endMs) return false;
      } else if (bucketParam === 'upcoming') {
        if (task.status !== 'pending' || !task.due_at || Date.parse(task.due_at) < nowMs) {
          return false;
        }
      } else if (bucketParam === 'completed') {
        if (task.status !== 'completed') return false;
      } else if (bucketParam === 'archived') {
        if (task.status !== 'archived') return false;
      }

      if (dateParam) {
        if (!task.due_at) return false;
        const taskDateStr = new Intl.DateTimeFormat('en-CA', {
          timeZone: timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(task.due_at));
        if (taskDateStr !== dateParam) return false;
      }

      if (searchParam) {
        const hay = `${task.title} ${task.description} ${task.category}`.toLowerCase();
        if (!hay.includes(searchParam)) return false;
      }

      return true;
    });

    res.json({
      tasks: filtered,
      categories,
      counts,
      timezone,
    });
  } catch {
    res.status(500).json({ error: 'Unexpected error loading tasks.' });
  }
});

router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid task payload.',
    });
    return;
  }

  const userClient = createUserSupabaseClient(accessToken);

  try {
    const { reminder_minutes_before, ...taskInput } = parsed.data;
    const { data: created, error } = await userClient
      .from('user_tasks')
      .insert({
        user_id: user.id,
        title: taskInput.title,
        description: taskInput.description,
        priority: taskInput.priority,
        category: taskInput.category,
        due_at: taskInput.due_at,
        due_has_time: taskInput.due_has_time,
        recurrence_rule: taskInput.recurrence_rule,
        recurrence_interval: taskInput.recurrence_interval,
        status: 'pending',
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
      res.status(400).json({ error: 'Unable to create task.' });
      return;
    }

    if (reminder_minutes_before !== null && created.due_at) {
      const profileRes = await userClient
        .from('user_profiles')
        .select('timezone')
        .eq('id', user.id)
        .maybeSingle();

      const remindMs = Date.parse(created.due_at) - reminder_minutes_before * 60 * 1000;
      await userClient.from('user_reminders').insert({
        user_id: user.id,
        title: created.title,
        notes: created.description || '',
        remind_at: new Date(remindMs).toISOString(),
        timezone: getSafeTimezone(profileRes.data?.timezone),
        repeat_interval: created.recurrence_rule,
        status: 'pending',
        task_id: created.id,
        offset_minutes_before: reminder_minutes_before,
      });
    }

    res.status(201).json({ task: created });
  } catch {
    res.status(500).json({ error: 'Unexpected error creating task.' });
  }
});

router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid task identifier.' });
    return;
  }

  const parsed = updateTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid task update.',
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
    if (parsed.data.status === 'completed') {
      updatePayload.completed_at = new Date().toISOString();
      updatePayload.archived_at = null;
    } else if (parsed.data.status === 'archived') {
      updatePayload.archived_at = new Date().toISOString();
    } else if (parsed.data.status === 'pending') {
      updatePayload.completed_at = null;
      updatePayload.archived_at = null;
    }

    const { data: updated, error } = await userClient
      .from('user_tasks')
      .update(updatePayload)
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to update task.' });
      return;
    }

    if (!updated) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    res.json({ task: updated });
  } catch {
    res.status(500).json({ error: 'Unexpected error updating task.' });
  }
});

router.post('/:id/complete', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid task identifier.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const [taskRes, profileRes] = await Promise.all([
      userClient
        .from('user_tasks')
        .select('*')
        .eq('id', idParsed.data)
        .eq('user_id', user.id)
        .maybeSingle(),
      userClient.from('user_profiles').select('timezone').eq('id', user.id).maybeSingle(),
    ]);

    if (!taskRes.data) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    const existing = taskRes.data as StoredTask;
    const nowIso = new Date().toISOString();

    const { data: completedTask, error: compErr } = await userClient
      .from('user_tasks')
      .update({ status: 'completed', completed_at: nowIso, archived_at: null })
      .eq('id', existing.id)
      .eq('user_id', user.id)
      .select('*')
      .single();

    if (compErr || !completedTask) {
      res.status(400).json({ error: 'Unable to complete task.' });
      return;
    }

    let nextRecurringTask: StoredTask | null = null;
    if (existing.recurrence_rule !== 'none' && existing.status !== 'completed') {
      const tz = getSafeTimezone(profileRes.data?.timezone);
      const baseIso = existing.due_at || nowIso;
      const nextDueIso = advanceIsoDateByRecurrence(
        baseIso,
        existing.recurrence_rule,
        existing.recurrence_interval || 1,
        tz
      );

      if (nextDueIso) {
        const { data: nextCreated } = await userClient
          .from('user_tasks')
          .insert({
            user_id: user.id,
            title: existing.title,
            description: existing.description,
            priority: existing.priority,
            category: existing.category,
            due_at: nextDueIso,
            due_has_time: existing.due_has_time,
            recurrence_rule: existing.recurrence_rule,
            recurrence_interval: existing.recurrence_interval || 1,
            status: 'pending',
          })
          .select('*')
          .single();

        if (nextCreated) {
          nextRecurringTask = nextCreated as StoredTask;
        }
      }
    }

    res.json({
      task: completedTask,
      nextRecurringTask,
    });
  } catch {
    res.status(500).json({ error: 'Unexpected error completing task.' });
  }
});

router.post('/:id/archive', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid task identifier.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: updated, error } = await userClient
      .from('user_tasks')
      .update({ status: 'archived', archived_at: new Date().toISOString() })
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to archive task.' });
      return;
    }

    if (!updated) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    res.json({ task: updated });
  } catch {
    res.status(500).json({ error: 'Unexpected error archiving task.' });
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid task identifier.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: deleted, error } = await userClient
      .from('user_tasks')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to delete task.' });
      return;
    }

    if (!deleted) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }

    res.json({ deletedId: deleted.id });
  } catch {
    res.status(500).json({ error: 'Unexpected error deleting task.' });
  }
});

export default router;
