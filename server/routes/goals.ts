import { Router, type Response } from 'express';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { recordActivityEvent } from '../services/activityService.ts';
import {
  getUserGoalById,
  isMissingGoalsTableError,
  listUserGoalsWithDetails,
  recalculateGoalProgressIfAuto,
  verifyLinkedEntityOwnership,
  type GoalCategory,
  type GoalStatus,
} from '../services/goalsService.ts';
import {
  createGoalLinkSchema,
  createGoalSchema,
  createMilestoneSchema,
  GOAL_CATEGORIES,
  GOAL_STATUSES,
  updateGoalSchema,
  updateMilestoneSchema,
  uuidParamSchema,
} from '../validation/goalsActivitySchema.ts';

const router = Router();
router.use(requireAuth);

function handleGoalsError(res: Response, err: unknown, fallback: string): void {
  if (err && typeof err === 'object' && isMissingGoalsTableError(err as { code?: string })) {
    res.status(503).json({
      code: 'MIGRATION_REQUIRED',
      error:
        'Personal Goals tables are not created yet. Apply supabase/migrations/008_create_goals_and_activity.sql.',
    });
    return;
  }
  console.error('[goalsRoute]', fallback, err);
  res.status(500).json({ error: fallback });
}

router.get('/link-options', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const userId = req.authUser!.id;
    const [tasksRes, remRes, savRes] = await Promise.all([
      userClient
        .from('user_tasks')
        .select('id, title, status')
        .eq('user_id', userId)
        .neq('status', 'archived')
        .order('created_at', { ascending: false })
        .limit(40),
      userClient
        .from('user_reminders')
        .select('id, title, status')
        .eq('user_id', userId)
        .in('status', ['pending', 'snoozed'])
        .order('remind_at', { ascending: true })
        .limit(40),
      userClient
        .from('savings_goals')
        .select('id, name, status')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    res.json({
      tasks: tasksRes.error ? [] : tasksRes.data || [],
      reminders: remRes.error ? [] : remRes.data || [],
      savingsGoals: savRes.error ? [] : savRes.data || [],
    });
  } catch (err) {
    handleGoalsError(res, err, 'Unable to load linkable items.');
  }
});

router.get('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const statusRaw = typeof req.query.status === 'string' ? req.query.status : 'all';
    const categoryRaw = typeof req.query.category === 'string' ? req.query.category : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;

    const status = (GOAL_STATUSES as readonly string[]).includes(statusRaw)
      ? (statusRaw as GoalStatus)
      : 'all';
    const category = (GOAL_CATEGORIES as readonly string[]).includes(categoryRaw)
      ? (categoryRaw as GoalCategory)
      : 'all';

    const data = await listUserGoalsWithDetails(userClient, req.authUser!.id, {
      status,
      category,
      search,
    });
    res.json(data);
  } catch (err) {
    handleGoalsError(res, err, 'Unable to load personal goals.');
  }
});

router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = createGoalSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid goal data.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const userId = req.authUser!.id;

    if (parsed.data.linked_savings_goal_id) {
      const check = await verifyLinkedEntityOwnership(
        userClient,
        userId,
        'savings_goal',
        parsed.data.linked_savings_goal_id
      );
      if (!check.exists) {
        res.status(404).json({ error: 'Selected savings goal was not found.' });
        return;
      }
    }

    const { data, error } = await userClient
      .from('user_goals')
      .insert({
        user_id: userId,
        title: parsed.data.title,
        description: parsed.data.description,
        category: parsed.data.category,
        priority: parsed.data.priority,
        progress_mode: parsed.data.progress_mode,
        progress_percent: parsed.data.progress_mode === 'manual' ? parsed.data.progress_percent : 0,
        start_date: parsed.data.start_date,
        target_date: parsed.data.target_date,
        linked_savings_goal_id: parsed.data.linked_savings_goal_id,
      })
      .select('id')
      .single();
    if (error) throw error;

    const goal = await getUserGoalById(userClient, userId, String(data.id));
    await recordActivityEvent({
      userClient,
      userId,
      module: 'goals',
      eventType: 'goal_created',
      description: `Created goal "${parsed.data.title}" (${parsed.data.category}).`,
      metadata: { goal_id: data.id, category: parsed.data.category, priority: parsed.data.priority },
    });

    res.status(201).json({ goal });
  } catch (err) {
    handleGoalsError(res, err, 'Unable to create personal goal.');
  }
});

router.get('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid goal ID.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const goal = await getUserGoalById(userClient, req.authUser!.id, idParsed.data);
    if (!goal) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }
    res.json({ goal });
  } catch (err) {
    handleGoalsError(res, err, 'Unable to load goal details.');
  }
});

router.patch('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid goal ID.' });
    return;
  }
  const parsed = updateGoalSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid goal update.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const userId = req.authUser!.id;
    const existing = await getUserGoalById(userClient, userId, idParsed.data);
    if (!existing) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }

    const nextStart = parsed.data.start_date !== undefined ? parsed.data.start_date : existing.start_date;
    const nextTarget = parsed.data.target_date !== undefined ? parsed.data.target_date : existing.target_date;
    if (nextStart && nextTarget && nextTarget < nextStart) {
      res.status(400).json({ error: 'Target date must be on or after the start date.' });
      return;
    }

    if (parsed.data.linked_savings_goal_id) {
      const check = await verifyLinkedEntityOwnership(
        userClient,
        userId,
        'savings_goal',
        parsed.data.linked_savings_goal_id
      );
      if (!check.exists) {
        res.status(404).json({ error: 'Selected savings goal was not found.' });
        return;
      }
    }

    const patch: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.status === 'completed') {
      patch.completed_at = new Date().toISOString();
      patch.archived_at = null;
      if (parsed.data.progress_percent === undefined) patch.progress_percent = 100;
    } else if (parsed.data.status === 'archived') {
      patch.archived_at = new Date().toISOString();
    } else if (parsed.data.status === 'active' || parsed.data.status === 'paused') {
      patch.completed_at = null;
      patch.archived_at = null;
    }

    const { error } = await userClient
      .from('user_goals')
      .update(patch)
      .eq('id', idParsed.data)
      .eq('user_id', userId);
    if (error) throw error;

    if (parsed.data.progress_mode === 'auto' && parsed.data.status !== 'completed') {
      await recalculateGoalProgressIfAuto(userClient, userId, idParsed.data);
    }

    const updated = await getUserGoalById(userClient, userId, idParsed.data);
    const eventType =
      parsed.data.status === 'completed'
        ? 'goal_completed'
        : parsed.data.status === 'paused'
          ? 'goal_paused'
          : parsed.data.status === 'archived'
            ? 'goal_archived'
            : parsed.data.status === 'active' && existing.status !== 'active'
              ? 'goal_resumed'
              : 'goal_updated';

    await recordActivityEvent({
      userClient,
      userId,
      module: 'goals',
      eventType,
      description: `Updated goal "${updated?.title || existing.title}" (${updated?.status || existing.status}).`,
      metadata: {
        goal_id: idParsed.data,
        status: updated?.status,
        progress_percent: updated?.progress_percent,
      },
    });

    res.json({ goal: updated });
  } catch (err) {
    handleGoalsError(res, err, 'Unable to update personal goal.');
  }
});

router.delete('/:id', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid goal ID.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const userId = req.authUser!.id;
    const { data, error } = await userClient
      .from('user_goals')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', userId)
      .select('id, title')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }

    await recordActivityEvent({
      userClient,
      userId,
      module: 'goals',
      eventType: 'goal_deleted',
      description: `Deleted goal "${data.title}".`,
      metadata: { goal_id: data.id },
    });

    res.json({ deletedId: data.id });
  } catch (err) {
    handleGoalsError(res, err, 'Unable to delete personal goal.');
  }
});

// Milestones
router.get('/:id/milestones', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid goal ID.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const goal = await getUserGoalById(userClient, req.authUser!.id, idParsed.data);
    if (!goal) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }
    res.json({ milestones: goal.milestones });
  } catch (err) {
    handleGoalsError(res, err, 'Unable to load milestones.');
  }
});

router.post('/:id/milestones', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid goal ID.' });
    return;
  }
  const parsed = createMilestoneSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid milestone data.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const userId = req.authUser!.id;
    const goal = await getUserGoalById(userClient, userId, idParsed.data);
    if (!goal) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }

    const { data, error } = await userClient
      .from('goal_milestones')
      .insert({
        goal_id: idParsed.data,
        user_id: userId,
        title: parsed.data.title,
        description: parsed.data.description,
        due_date: parsed.data.due_date,
        status: parsed.data.status,
        sort_order: parsed.data.sort_order ?? goal.milestones.length,
        completed_at: parsed.data.status === 'completed' ? new Date().toISOString() : null,
      })
      .select('*')
      .single();
    if (error) throw error;

    await recalculateGoalProgressIfAuto(userClient, userId, idParsed.data);
    const updatedGoal = await getUserGoalById(userClient, userId, idParsed.data);

    await recordActivityEvent({
      userClient,
      userId,
      module: 'goals',
      eventType: 'milestone_created',
      description: `Added milestone "${parsed.data.title}" to goal "${goal.title}".`,
      metadata: { goal_id: idParsed.data, milestone_id: data.id },
    });

    res.status(201).json({ milestone: data, goal: updatedGoal });
  } catch (err) {
    handleGoalsError(res, err, 'Unable to create milestone.');
  }
});

router.patch('/:id/milestones/:milestoneId', async (req: AuthenticatedRequest, res: Response) => {
  const goalIdParsed = uuidParamSchema.safeParse(req.params.id);
  const milestoneIdParsed = uuidParamSchema.safeParse(req.params.milestoneId);
  if (!goalIdParsed.success || !milestoneIdParsed.success) {
    res.status(400).json({ error: 'Invalid goal or milestone ID.' });
    return;
  }
  const parsed = updateMilestoneSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid milestone update.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const userId = req.authUser!.id;
    const patch: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.status === 'completed') {
      patch.completed_at = new Date().toISOString();
    } else if (parsed.data.status === 'pending' || parsed.data.status === 'in_progress') {
      patch.completed_at = null;
    }

    const { data, error } = await userClient
      .from('goal_milestones')
      .update(patch)
      .eq('id', milestoneIdParsed.data)
      .eq('goal_id', goalIdParsed.data)
      .eq('user_id', userId)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'Milestone not found.' });
      return;
    }

    await recalculateGoalProgressIfAuto(userClient, userId, goalIdParsed.data);
    const updatedGoal = await getUserGoalById(userClient, userId, goalIdParsed.data);

    await recordActivityEvent({
      userClient,
      userId,
      module: 'goals',
      eventType: parsed.data.status === 'completed' ? 'milestone_completed' : 'milestone_updated',
      description: `Updated milestone "${data.title}" (${data.status}).`,
      metadata: {
        goal_id: goalIdParsed.data,
        milestone_id: data.id,
        status: data.status,
      },
    });

    res.json({ milestone: data, goal: updatedGoal });
  } catch (err) {
    handleGoalsError(res, err, 'Unable to update milestone.');
  }
});

router.delete('/:id/milestones/:milestoneId', async (req: AuthenticatedRequest, res: Response) => {
  const goalIdParsed = uuidParamSchema.safeParse(req.params.id);
  const milestoneIdParsed = uuidParamSchema.safeParse(req.params.milestoneId);
  if (!goalIdParsed.success || !milestoneIdParsed.success) {
    res.status(400).json({ error: 'Invalid goal or milestone ID.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const userId = req.authUser!.id;
    const { data, error } = await userClient
      .from('goal_milestones')
      .delete()
      .eq('id', milestoneIdParsed.data)
      .eq('goal_id', goalIdParsed.data)
      .eq('user_id', userId)
      .select('id, title')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'Milestone not found.' });
      return;
    }

    await recalculateGoalProgressIfAuto(userClient, userId, goalIdParsed.data);
    const updatedGoal = await getUserGoalById(userClient, userId, goalIdParsed.data);

    await recordActivityEvent({
      userClient,
      userId,
      module: 'goals',
      eventType: 'milestone_deleted',
      description: `Deleted milestone "${data.title}".`,
      metadata: { goal_id: goalIdParsed.data, milestone_id: data.id },
    });

    res.json({ deletedId: data.id, goal: updatedGoal });
  } catch (err) {
    handleGoalsError(res, err, 'Unable to delete milestone.');
  }
});

// Links to existing tasks, reminders, or financial savings goals
router.post('/:id/links', async (req: AuthenticatedRequest, res: Response) => {
  const goalIdParsed = uuidParamSchema.safeParse(req.params.id);
  if (!goalIdParsed.success) {
    res.status(400).json({ error: 'Invalid goal ID.' });
    return;
  }
  const parsed = createGoalLinkSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid link payload.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const userId = req.authUser!.id;
    const goal = await getUserGoalById(userClient, userId, goalIdParsed.data);
    if (!goal) {
      res.status(404).json({ error: 'Goal not found.' });
      return;
    }

    const owned = await verifyLinkedEntityOwnership(
      userClient,
      userId,
      parsed.data.entity_type,
      parsed.data.entity_id
    );
    if (!owned.exists) {
      res.status(404).json({ error: `Linked ${parsed.data.entity_type.replace('_', ' ')} was not found.` });
      return;
    }

    const { error } = await userClient.from('goal_links').upsert(
      {
        goal_id: goalIdParsed.data,
        user_id: userId,
        entity_type: parsed.data.entity_type,
        entity_id: parsed.data.entity_id,
      },
      { onConflict: 'goal_id,entity_type,entity_id' }
    );
    if (error) throw error;

    const updatedGoal = await getUserGoalById(userClient, userId, goalIdParsed.data);
    await recordActivityEvent({
      userClient,
      userId,
      module: 'goals',
      eventType: 'goal_linked',
      description: `Linked ${parsed.data.entity_type.replace('_', ' ')} to goal "${goal.title}".`,
      metadata: {
        goal_id: goalIdParsed.data,
        entity_type: parsed.data.entity_type,
      },
    });

    res.status(201).json({ goal: updatedGoal });
  } catch (err) {
    handleGoalsError(res, err, 'Unable to link item to goal.');
  }
});

router.delete('/:id/links/:linkId', async (req: AuthenticatedRequest, res: Response) => {
  const goalIdParsed = uuidParamSchema.safeParse(req.params.id);
  const linkIdParsed = uuidParamSchema.safeParse(req.params.linkId);
  if (!goalIdParsed.success || !linkIdParsed.success) {
    res.status(400).json({ error: 'Invalid goal or link ID.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const userId = req.authUser!.id;
    const { data, error } = await userClient
      .from('goal_links')
      .delete()
      .eq('id', linkIdParsed.data)
      .eq('goal_id', goalIdParsed.data)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'Goal link not found.' });
      return;
    }

    const updatedGoal = await getUserGoalById(userClient, userId, goalIdParsed.data);
    res.json({ deletedId: data.id, goal: updatedGoal });
  } catch (err) {
    handleGoalsError(res, err, 'Unable to remove goal link.');
  }
});

export default router;
