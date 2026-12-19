import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProductivityToolActionRecord } from './assistantProductivityTools.ts';
import {
  getUserActivitySummary,
  isMissingActivityTableError,
  listUserActivityLogs,
  recordActivityEvent,
  type ActivityModule,
} from './activityService.ts';
import {
  findUserGoalByTitleOrId,
  getUserGoalById,
  isMissingGoalsTableError,
  listUserGoalsWithDetails,
  recalculateGoalProgressIfAuto,
  type GoalCategory,
  type GoalPriority,
  type GoalStatus,
  type MilestoneStatus,
} from './goalsService.ts';
import { ACTIVITY_MODULES, GOAL_CATEGORIES, GOAL_PRIORITIES, GOAL_STATUSES, MILESTONE_STATUSES } from '../validation/goalsActivitySchema.ts';

export const GOALS_ACTIVITY_TOOL_DECLARATIONS = [
  {
    type: 'function' as const,
    name: 'create_goal',
    description:
      'Create a new personal goal in GENIC Personal Goals (/app/goals). Use this for life, career, education, business, health, family, travel, or personal financial goals (separate from Finance savings goals).',
    parameters: {
      type: 'object' as const,
      properties: {
        title: { type: 'string', description: 'Short, clear goal title.' },
        description: { type: 'string', description: 'Optional goal details or why it matters.' },
        category: {
          type: 'string',
          enum: [...GOAL_CATEGORIES],
          description: 'Goal category (default Personal).',
        },
        priority: {
          type: 'string',
          enum: [...GOAL_PRIORITIES],
          description: 'Priority level (default medium).',
        },
        start_date: { type: 'string', description: 'Optional YYYY-MM-DD start date.' },
        target_date: { type: 'string', description: 'Optional YYYY-MM-DD target date.' },
      },
      required: ['title'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_goals',
    description:
      'List the user’s personal goals along with progress, overdue status, milestones count, and summary counts.',
    parameters: {
      type: 'object' as const,
      properties: {
        status: {
          type: 'string',
          enum: ['all', ...GOAL_STATUSES],
          description: 'Filter by goal status (default all).',
        },
        category: {
          type: 'string',
          enum: ['all', ...GOAL_CATEGORIES],
          description: 'Optional category filter.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'update_goal',
    description:
      'Update an existing personal goal (title, description, category, priority, status, dates, or manual progress). For archiving a goal, set confirmed=true ONLY after explicit user confirmation.',
    parameters: {
      type: 'object' as const,
      properties: {
        goal_id: { type: 'string', description: 'Optional exact UUID of the goal.' },
        goal_title: { type: 'string', description: 'Title or keyword matching the goal.' },
        title: { type: 'string' },
        description: { type: 'string' },
        category: { type: 'string', enum: [...GOAL_CATEGORIES] },
        priority: { type: 'string', enum: [...GOAL_PRIORITIES] },
        status: { type: 'string', enum: [...GOAL_STATUSES] },
        progress_percent: { type: 'number', description: 'Manual progress percentage 0-100.' },
        target_date: { type: 'string', description: 'YYYY-MM-DD target date.' },
        confirmed: {
          type: 'boolean',
          description: 'Must be true before archiving or making destructive changes.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'complete_goal',
    description: 'Mark a personal goal as completed (progress 100%).',
    parameters: {
      type: 'object' as const,
      properties: {
        goal_id: { type: 'string' },
        goal_title: { type: 'string', description: 'Title or keyword matching the goal.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_goal_milestone',
    description: 'Add a milestone step under an existing personal goal.',
    parameters: {
      type: 'object' as const,
      properties: {
        goal_id: { type: 'string' },
        goal_title: { type: 'string', description: 'Title or keyword matching the parent goal.' },
        title: { type: 'string', description: 'Milestone title.' },
        description: { type: 'string' },
        due_date: { type: 'string', description: 'Optional YYYY-MM-DD due date.' },
      },
      required: ['title'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_goal_milestone',
    description: 'Update or complete a milestone under a personal goal (automatically updates goal progress when in auto mode).',
    parameters: {
      type: 'object' as const,
      properties: {
        goal_id: { type: 'string' },
        goal_title: { type: 'string' },
        milestone_id: { type: 'string' },
        milestone_title: { type: 'string', description: 'Milestone title or keyword.' },
        status: { type: 'string', enum: [...MILESTONE_STATUSES] },
        due_date: { type: 'string', description: 'YYYY-MM-DD due date.' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_goal_progress',
    description:
      'Retrieve overall personal goals progress summary, overdue goals, average completion percent, and upcoming milestones (or details for one specific goal).',
    parameters: {
      type: 'object' as const,
      properties: {
        goal_id: { type: 'string' },
        goal_title: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_activity_history',
    description:
      'Read the user’s real privacy-filtered unified activity history across GENIC modules (AI, memory, tasks, calendar, reminders, notifications, finance, savings goals, music, browser, goals).',
    parameters: {
      type: 'object' as const,
      properties: {
        module: { type: 'string', enum: [...ACTIVITY_MODULES] },
        event_type: { type: 'string' },
        days: { type: 'number', description: 'Lookback window in days (default 14, max 365).' },
        limit: { type: 'number', description: 'Max records to return (default 15, max 50).' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_activity_summary',
    description:
      'Summarize the user’s recent GENIC activity counts by module and event type for a real AI-assisted review.',
    parameters: {
      type: 'object' as const,
      properties: {
        days: { type: 'number', description: 'Lookback window in days (default 30, max 365).' },
      },
    },
  },
];

export const GOALS_ACTIVITY_TOOL_NAMES = new Set(
  GOALS_ACTIVITY_TOOL_DECLARATIONS.map((t) => t.name)
);

function isValidYmd(raw: unknown): raw is string {
  return typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim());
}

export async function executeGoalsActivityToolCall(params: {
  name: string;
  args: Record<string, unknown>;
  userClient: SupabaseClient;
  userId: string;
}): Promise<{
  output: Record<string, unknown>;
  action?: ProductivityToolActionRecord;
}> {
  const { name, args, userClient, userId } = params;

  try {
    if (name === 'create_goal') {
      const title = typeof args.title === 'string' ? args.title.trim().slice(0, 160) : '';
      if (!title) return { output: { ok: false, error: 'Goal title is required.' } };

      const category = (GOAL_CATEGORIES as readonly string[]).includes(String(args.category))
        ? (String(args.category) as GoalCategory)
        : 'Personal';
      const priority = (GOAL_PRIORITIES as readonly string[]).includes(String(args.priority))
        ? (String(args.priority) as GoalPriority)
        : 'medium';
      const description = typeof args.description === 'string' ? args.description.trim().slice(0, 2000) : '';
      const start_date = isValidYmd(args.start_date) ? args.start_date.trim() : null;
      const target_date = isValidYmd(args.target_date) ? args.target_date.trim() : null;

      if (start_date && target_date && target_date < start_date) {
        return { output: { ok: false, error: 'Target date must be on or after the start date.' } };
      }

      const { data, error } = await userClient
        .from('user_goals')
        .insert({
          user_id: userId,
          title,
          description,
          category,
          priority,
          start_date,
          target_date,
        })
        .select('*')
        .single();
      if (error) throw error;

      await recordActivityEvent({
        userClient,
        userId,
        module: 'goals',
        eventType: 'goal_created',
        description: `AI created goal "${title}" (${category}).`,
        metadata: { goal_id: data.id, category, priority, source: 'assistant' },
      });

      return {
        output: { ok: true, goal: data },
        action: {
          tool: 'create_goal',
          summary: `Created goal: ${title}`,
          entityType: 'goal',
          entityId: String(data.id),
        },
      };
    }

    if (name === 'list_goals') {
      const status =
        typeof args.status === 'string' && (GOAL_STATUSES as readonly string[]).includes(args.status)
          ? (args.status as GoalStatus)
          : 'all';
      const category =
        typeof args.category === 'string' && (GOAL_CATEGORIES as readonly string[]).includes(args.category)
          ? (args.category as GoalCategory)
          : 'all';

      const { goals, summary } = await listUserGoalsWithDetails(userClient, userId, { status, category });
      return {
        output: {
          ok: true,
          summary,
          goals: goals.map((g) => ({
            id: g.id,
            title: g.title,
            category: g.category,
            priority: g.priority,
            status: g.status,
            progress_percent: g.progress_percent,
            progress_mode: g.progress_mode,
            target_date: g.target_date,
            is_overdue: g.is_overdue,
            milestones_total: g.milestones.length,
            milestones_completed: g.milestones.filter((m) => m.status === 'completed').length,
            links_count: g.links.length,
          })),
        },
      };
    }

    if (name === 'update_goal') {
      const target = await findUserGoalByTitleOrId(userClient, userId, {
        goalId: typeof args.goal_id === 'string' ? args.goal_id : undefined,
        goalTitle: typeof args.goal_title === 'string' ? args.goal_title : undefined,
      });
      if (!target) {
        return { output: { ok: false, error: 'Could not find a matching personal goal.' } };
      }

      if (args.status === 'archived' && args.confirmed !== true) {
        return {
          output: {
            ok: false,
            requiresConfirmation: true,
            code: 'CONFIRMATION_REQUIRED',
            error: `Please confirm with the user before archiving the goal "${target.title}".`,
          },
        };
      }

      const patch: Record<string, unknown> = {};
      if (typeof args.title === 'string' && args.title.trim()) patch.title = args.title.trim().slice(0, 160);
      if (typeof args.description === 'string') patch.description = args.description.trim().slice(0, 2000);
      if (typeof args.category === 'string' && (GOAL_CATEGORIES as readonly string[]).includes(args.category)) {
        patch.category = args.category;
      }
      if (typeof args.priority === 'string' && (GOAL_PRIORITIES as readonly string[]).includes(args.priority)) {
        patch.priority = args.priority;
      }
      if (typeof args.status === 'string' && (GOAL_STATUSES as readonly string[]).includes(args.status)) {
        patch.status = args.status;
        if (args.status === 'completed') {
          patch.completed_at = new Date().toISOString();
          patch.progress_percent = 100;
        } else if (args.status === 'archived') {
          patch.archived_at = new Date().toISOString();
        } else {
          patch.completed_at = null;
          patch.archived_at = null;
        }
      }
      if (typeof args.progress_percent === 'number' && Number.isFinite(args.progress_percent)) {
        patch.progress_mode = 'manual';
        patch.progress_percent = Math.min(100, Math.max(0, Math.round(args.progress_percent)));
      }
      if (isValidYmd(args.target_date)) {
        patch.target_date = args.target_date.trim();
      }

      if (Object.keys(patch).length === 0) {
        return { output: { ok: false, error: 'No valid goal fields were provided to update.' } };
      }

      const { error } = await userClient
        .from('user_goals')
        .update(patch)
        .eq('id', target.id)
        .eq('user_id', userId);
      if (error) throw error;

      const updated = await getUserGoalById(userClient, userId, target.id);
      await recordActivityEvent({
        userClient,
        userId,
        module: 'goals',
        eventType: 'goal_updated',
        description: `AI updated goal "${updated?.title || target.title}".`,
        metadata: { goal_id: target.id, status: updated?.status, source: 'assistant' },
      });

      return {
        output: { ok: true, goal: updated },
        action: {
          tool: 'update_goal',
          summary: `Updated goal: ${updated?.title || target.title}`,
          entityType: 'goal',
          entityId: target.id,
        },
      };
    }

    if (name === 'complete_goal') {
      const target = await findUserGoalByTitleOrId(userClient, userId, {
        goalId: typeof args.goal_id === 'string' ? args.goal_id : undefined,
        goalTitle: typeof args.goal_title === 'string' ? args.goal_title : undefined,
      });
      if (!target) {
        return { output: { ok: false, error: 'Could not find a matching personal goal.' } };
      }

      const { error } = await userClient
        .from('user_goals')
        .update({
          status: 'completed',
          progress_percent: 100,
          completed_at: new Date().toISOString(),
          archived_at: null,
        })
        .eq('id', target.id)
        .eq('user_id', userId);
      if (error) throw error;

      const updated = await getUserGoalById(userClient, userId, target.id);
      await recordActivityEvent({
        userClient,
        userId,
        module: 'goals',
        eventType: 'goal_completed',
        description: `AI marked goal "${target.title}" as completed.`,
        metadata: { goal_id: target.id, source: 'assistant' },
      });

      return {
        output: { ok: true, goal: updated },
        action: {
          tool: 'complete_goal',
          summary: `Completed goal: ${target.title}`,
          entityType: 'goal',
          entityId: target.id,
        },
      };
    }

    if (name === 'create_goal_milestone') {
      const title = typeof args.title === 'string' ? args.title.trim().slice(0, 160) : '';
      if (!title) return { output: { ok: false, error: 'Milestone title is required.' } };

      const target = await findUserGoalByTitleOrId(userClient, userId, {
        goalId: typeof args.goal_id === 'string' ? args.goal_id : undefined,
        goalTitle: typeof args.goal_title === 'string' ? args.goal_title : undefined,
      });
      if (!target) {
        return { output: { ok: false, error: 'Could not find a matching parent goal.' } };
      }

      const { data, error } = await userClient
        .from('goal_milestones')
        .insert({
          goal_id: target.id,
          user_id: userId,
          title,
          description: typeof args.description === 'string' ? args.description.trim().slice(0, 1000) : '',
          due_date: isValidYmd(args.due_date) ? args.due_date.trim() : null,
          sort_order: target.milestones.length,
        })
        .select('*')
        .single();
      if (error) throw error;

      await recalculateGoalProgressIfAuto(userClient, userId, target.id);
      const updatedGoal = await getUserGoalById(userClient, userId, target.id);

      await recordActivityEvent({
        userClient,
        userId,
        module: 'goals',
        eventType: 'milestone_created',
        description: `AI added milestone "${title}" to goal "${target.title}".`,
        metadata: { goal_id: target.id, milestone_id: data.id, source: 'assistant' },
      });

      return {
        output: { ok: true, milestone: data, goalProgress: updatedGoal?.progress_percent },
        action: {
          tool: 'create_goal_milestone',
          summary: `Added milestone "${title}" to ${target.title}`,
          entityType: 'goal',
          entityId: target.id,
        },
      };
    }

    if (name === 'update_goal_milestone') {
      const target = await findUserGoalByTitleOrId(userClient, userId, {
        goalId: typeof args.goal_id === 'string' ? args.goal_id : undefined,
        goalTitle: typeof args.goal_title === 'string' ? args.goal_title : undefined,
      });
      if (!target) {
        return { output: { ok: false, error: 'Could not find a matching parent goal.' } };
      }

      const mId = typeof args.milestone_id === 'string' ? args.milestone_id : '';
      const mNeedle = typeof args.milestone_title === 'string' ? args.milestone_title.trim().toLowerCase() : '';
      const milestone =
        target.milestones.find((m) => m.id === mId) ||
        (mNeedle
          ? target.milestones.find((m) => m.title.toLowerCase() === mNeedle) ||
            target.milestones.find((m) => m.title.toLowerCase().includes(mNeedle))
          : null);
      if (!milestone) {
        return { output: { ok: false, error: 'Could not find a matching milestone on that goal.' } };
      }

      const patch: Record<string, unknown> = {};
      if (typeof args.status === 'string' && (MILESTONE_STATUSES as readonly string[]).includes(args.status)) {
        patch.status = args.status as MilestoneStatus;
        patch.completed_at = args.status === 'completed' ? new Date().toISOString() : null;
      }
      if (isValidYmd(args.due_date)) {
        patch.due_date = args.due_date.trim();
      }
      if (Object.keys(patch).length === 0) {
        return { output: { ok: false, error: 'No milestone changes specified.' } };
      }

      const { data, error } = await userClient
        .from('goal_milestones')
        .update(patch)
        .eq('id', milestone.id)
        .eq('goal_id', target.id)
        .eq('user_id', userId)
        .select('*')
        .single();
      if (error) throw error;

      await recalculateGoalProgressIfAuto(userClient, userId, target.id);
      const updatedGoal = await getUserGoalById(userClient, userId, target.id);

      await recordActivityEvent({
        userClient,
        userId,
        module: 'goals',
        eventType: patch.status === 'completed' ? 'milestone_completed' : 'milestone_updated',
        description: `AI updated milestone "${milestone.title}" (${String(data.status)}).`,
        metadata: { goal_id: target.id, milestone_id: milestone.id, source: 'assistant' },
      });

      return {
        output: { ok: true, milestone: data, goalProgress: updatedGoal?.progress_percent },
        action: {
          tool: 'update_goal_milestone',
          summary: `Updated milestone "${milestone.title}" (${String(data.status)})`,
          entityType: 'goal',
          entityId: target.id,
        },
      };
    }

    if (name === 'get_goal_progress') {
      const hasTarget = Boolean(args.goal_id || args.goal_title);
      if (hasTarget) {
        const goal = await findUserGoalByTitleOrId(userClient, userId, {
          goalId: typeof args.goal_id === 'string' ? args.goal_id : undefined,
          goalTitle: typeof args.goal_title === 'string' ? args.goal_title : undefined,
        });
        if (!goal) {
          return { output: { ok: false, error: 'No matching personal goal found.' } };
        }
        return { output: { ok: true, goal } };
      }
      const { summary, goals } = await listUserGoalsWithDetails(userClient, userId);
      return {
        output: {
          ok: true,
          summary,
          overdueGoals: goals.filter((g) => g.is_overdue).map((g) => ({
            id: g.id,
            title: g.title,
            target_date: g.target_date,
            progress_percent: g.progress_percent,
          })),
        },
      };
    }

    if (name === 'get_activity_history') {
      const mod =
        typeof args.module === 'string' && (ACTIVITY_MODULES as readonly string[]).includes(args.module)
          ? (args.module as ActivityModule)
          : undefined;
      const days =
        typeof args.days === 'number' && Number.isFinite(args.days)
          ? Math.min(365, Math.max(1, Math.round(args.days)))
          : 14;
      const limit =
        typeof args.limit === 'number' && Number.isFinite(args.limit)
          ? Math.min(50, Math.max(1, Math.round(args.limit)))
          : 15;
      const fromIso = new Date(Date.now() - days * 86_400_000).toISOString();

      const logs = await listUserActivityLogs({
        userClient,
        userId,
        module: mod,
        eventType: typeof args.event_type === 'string' ? args.event_type.trim() : undefined,
        fromIso,
        limit,
        page: 1,
      });

      return {
        output: {
          ok: true,
          total: logs.total,
          windowDays: days,
          events: logs.items.map((ev) => ({
            module: ev.module,
            event_type: ev.event_type,
            description: ev.description,
            created_at: ev.created_at,
          })),
        },
        action: {
          tool: 'get_activity_history',
          summary: `Reviewed ${logs.items.length} activity event(s)`,
          entityType: 'activity',
        },
      };
    }

    if (name === 'get_activity_summary') {
      const days =
        typeof args.days === 'number' && Number.isFinite(args.days)
          ? Math.min(365, Math.max(1, Math.round(args.days)))
          : 30;
      const summary = await getUserActivitySummary({ userClient, userId, days });
      return {
        output: { ok: true, summary },
        action: {
          tool: 'get_activity_summary',
          summary: `Summarized ${summary.totalEvents} activity event(s) (${days}d)`,
          entityType: 'activity',
        },
      };
    }

    return { output: { ok: false, error: `Unknown goals/activity tool: ${name}` } };
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      (isMissingGoalsTableError(err as { code?: string }) ||
        isMissingActivityTableError(err as { code?: string }))
    ) {
      return {
        output: {
          ok: false,
          code: 'MIGRATION_REQUIRED',
          error:
            'Goals or Activity Log tables are not created yet. Apply supabase/migrations/008_create_goals_and_activity.sql.',
        },
      };
    }
    return {
      output: {
        ok: false,
        error: err instanceof Error ? err.message : 'Unable to execute goals/activity tool.',
      },
    };
  }
}
