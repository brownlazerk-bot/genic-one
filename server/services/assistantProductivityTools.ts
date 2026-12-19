import type { SupabaseClient } from '@supabase/supabase-js';
import {
  advanceIsoDateByRecurrence,
  expandCalendarEventsInRange,
  getSafeTimezone,
  getUserDayBounds,
  isMissingProductivityTableError,
  zonedDateTimeToUtcIso,
  type RecurrenceRule,
  type StoredCalendarEvent,
  type StoredReminder,
  type StoredTask,
} from './productivityService.ts';

export interface MusicClientTrackPayload {
  provider: 'youtube';
  video_id: string;
  url: string;
  title: string;
  channel_title: string;
  thumbnail_url: string | null;
  duration_ms: number | null;
}

export interface MusicClientCommandPayload {
  action: 'play_track' | 'enqueue_track' | 'pause' | 'resume' | 'next' | 'previous' | 'seek' | 'set_volume';
  provider: 'youtube';
  track?: MusicClientTrackPayload;
  queue?: MusicClientTrackPayload[];
  positionMs?: number;
  volumePercent?: number;
}

export interface ProductivityToolActionRecord {
  tool: string;
  summary: string;
  entityType: 'task' | 'event' | 'reminder' | 'briefing' | 'finance' | 'music' | 'browser' | 'goal' | 'activity';
  entityId?: string;
  musicCommand?: MusicClientCommandPayload;
}

export const PRODUCTIVITY_TOOL_DECLARATIONS = [
  {
    type: 'function' as const,
    name: 'get_daily_briefing',
    description:
      'Fetch the user’s real overdue tasks, tasks due today or upcoming soon, calendar events for a target date range, and pending/snoozed reminders. Always use this when asked what is planned today, what to prioritize, or schedule overview.',
    parameters: {
      type: 'object' as const,
      properties: {
        target_date_local: {
          type: 'string',
          description: 'Optional YYYY-MM-DD local date (defaults to user today).',
        },
        days_ahead: {
          type: 'number',
          description: 'Number of days ahead for calendar events (1 to 14, default 2).',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'list_tasks',
    description:
      'Query the user’s real tasks filtered by bucket (all, overdue, today, upcoming, completed, archived), priority, category, or search term.',
    parameters: {
      type: 'object' as const,
      properties: {
        bucket: {
          type: 'string',
          enum: ['all', 'overdue', 'today', 'upcoming', 'completed', 'archived'],
        },
        priority: {
          type: 'string',
          enum: ['low', 'medium', 'high', 'urgent'],
        },
        category: { type: 'string' },
        search: { type: 'string' },
        limit: { type: 'number' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_task',
    description:
      'Create a real task for the authenticated user. Only call when title is known and any date is clear.',
    parameters: {
      type: 'object' as const,
      properties: {
        title: { type: 'string', description: 'Concise task title.' },
        description: { type: 'string' },
        priority: {
          type: 'string',
          enum: ['low', 'medium', 'high', 'urgent'],
        },
        category: { type: 'string' },
        due_date_local: {
          type: 'string',
          description: 'Optional due date in YYYY-MM-DD in user local timezone.',
        },
        due_time_local: {
          type: 'string',
          description: 'Optional due time in 24-hour HH:MM in user local timezone.',
        },
        recurrence_rule: {
          type: 'string',
          enum: ['none', 'daily', 'weekly', 'monthly'],
        },
        reminder_minutes_before: {
          type: 'number',
          description: 'Optional reminder offset in minutes before due_at.',
        },
      },
      required: ['title'],
    },
  },
  {
    type: 'function' as const,
    name: 'update_task',
    description: 'Update an existing task belonging to the user.',
    parameters: {
      type: 'object' as const,
      properties: {
        task_id: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        priority: {
          type: 'string',
          enum: ['low', 'medium', 'high', 'urgent'],
        },
        category: { type: 'string' },
        due_date_local: { type: 'string' },
        due_time_local: { type: 'string' },
        status: {
          type: 'string',
          enum: ['pending', 'completed', 'archived'],
        },
      },
      required: ['task_id'],
    },
  },
  {
    type: 'function' as const,
    name: 'complete_task',
    description:
      'Mark a task completed (and create the next occurrence automatically if recurring).',
    parameters: {
      type: 'object' as const,
      properties: {
        task_id: { type: 'string' },
      },
      required: ['task_id'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_or_archive_task',
    description:
      'Archive or permanently delete a task. MUST set confirmed=true ONLY AFTER the user has explicitly confirmed deletion/archiving.',
    parameters: {
      type: 'object' as const,
      properties: {
        task_id: { type: 'string' },
        action: { type: 'string', enum: ['archive', 'delete'] },
        confirmed: { type: 'boolean' },
      },
      required: ['task_id', 'action'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_calendar_events',
    description:
      'List calendar events (including expanded recurring events) between two local dates YYYY-MM-DD.',
    parameters: {
      type: 'object' as const,
      properties: {
        start_date_local: { type: 'string', description: 'YYYY-MM-DD start date.' },
        end_date_local: { type: 'string', description: 'YYYY-MM-DD end date.' },
      },
      required: ['start_date_local', 'end_date_local'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_calendar_event',
    description:
      'Create a real calendar event in the user’s timezone. Only call when date and time (or all_day=true) are unambiguous.',
    parameters: {
      type: 'object' as const,
      properties: {
        title: { type: 'string' },
        description: { type: 'string' },
        location: { type: 'string' },
        start_date_local: { type: 'string', description: 'YYYY-MM-DD' },
        start_time_local: {
          type: 'string',
          description: 'HH:MM 24-hour time (required unless all_day is true).',
        },
        end_date_local: { type: 'string', description: 'Optional YYYY-MM-DD' },
        end_time_local: {
          type: 'string',
          description: 'Optional HH:MM 24-hour time (defaults to 1 hour after start).',
        },
        all_day: { type: 'boolean' },
        recurrence_rule: {
          type: 'string',
          enum: ['none', 'daily', 'weekly', 'monthly'],
        },
        linked_task_id: { type: 'string' },
        reminder_minutes_before: { type: 'number' },
      },
      required: ['title', 'start_date_local'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_calendar_event',
    description:
      'Delete a calendar event. MUST set confirmed=true ONLY AFTER user explicitly confirms.',
    parameters: {
      type: 'object' as const,
      properties: {
        event_id: { type: 'string' },
        confirmed: { type: 'boolean' },
      },
      required: ['event_id'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_reminders',
    description: 'List the user’s reminders (pending, snoozed, delivered, or completed).',
    parameters: {
      type: 'object' as const,
      properties: {
        status: {
          type: 'string',
          enum: ['active', 'pending', 'snoozed', 'delivered', 'completed', 'all'],
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'create_reminder',
    description:
      'Create a real reminder in user_reminders. Only call when both date and time are clear. If the user omitted a specific time or date or it is ambiguous, ask the user first instead of guessing silently.',
    parameters: {
      type: 'object' as const,
      properties: {
        title: { type: 'string' },
        notes: { type: 'string' },
        remind_date_local: { type: 'string', description: 'YYYY-MM-DD' },
        remind_time_local: { type: 'string', description: 'HH:MM 24-hour time' },
        repeat_interval: {
          type: 'string',
          enum: ['none', 'daily', 'weekly', 'monthly'],
        },
        task_id: { type: 'string' },
        event_id: { type: 'string' },
      },
      required: ['title', 'remind_date_local', 'remind_time_local'],
    },
  },
  {
    type: 'function' as const,
    name: 'snooze_or_complete_reminder',
    description: 'Snooze an active reminder by minutes or mark a reminder completed.',
    parameters: {
      type: 'object' as const,
      properties: {
        reminder_id: { type: 'string' },
        action: { type: 'string', enum: ['snooze', 'complete'] },
        snooze_minutes: { type: 'number' },
      },
      required: ['reminder_id', 'action'],
    },
  },
];

function parseYmd(ymd: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

function parseHm(hm: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hm || '').trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

function formatInTimezone(iso: string | null, timezone: string): string | null {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: getSafeTimezone(timezone),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export async function executeProductivityToolCall(params: {
  name: string;
  args: Record<string, unknown>;
  userClient: SupabaseClient;
  userId: string;
  timezone: string;
}): Promise<{ output: Record<string, unknown>; action?: ProductivityToolActionRecord }> {
  const tz = getSafeTimezone(params.timezone);
  const { userClient, userId, args } = params;

  try {
    switch (params.name) {
      case 'get_daily_briefing': {
        const daysAhead =
          typeof args.days_ahead === 'number'
            ? Math.min(Math.max(Math.round(args.days_ahead), 1), 14)
            : 2;

        const targetParsed =
          typeof args.target_date_local === 'string'
            ? parseYmd(args.target_date_local)
            : null;

        const dayBounds = getUserDayBounds(tz);
        const startIso = targetParsed
          ? zonedDateTimeToUtcIso(targetParsed.year, targetParsed.month, targetParsed.day, 0, 0, tz)
          : dayBounds.startOfDayIso;
        const endMs = Date.parse(startIso) + daysAhead * 24 * 60 * 60 * 1000 - 1;
        const endIso = new Date(endMs).toISOString();

        const [tasksRes, eventsRes, remRes] = await Promise.all([
          userClient
            .from('user_tasks')
            .select('id, title, priority, category, status, due_at, due_has_time, recurrence_rule')
            .eq('user_id', userId)
            .eq('status', 'pending')
            .order('due_at', { ascending: true, nullsFirst: false })
            .limit(40),
          userClient
            .from('calendar_events')
            .select('*')
            .eq('user_id', userId)
            .or(
              `and(recurrence_rule.eq.none,end_at.gte.${startIso},start_at.lte.${endIso}),and(recurrence_rule.neq.none,start_at.lte.${endIso})`
            )
            .limit(40),
          userClient
            .from('user_reminders')
            .select('id, title, remind_at, repeat_interval, status')
            .eq('user_id', userId)
            .in('status', ['pending', 'snoozed'])
            .order('remind_at', { ascending: true })
            .limit(25),
        ]);

        if (tasksRes.error && isMissingProductivityTableError(tasksRes.error)) {
          return {
            output: {
              error:
                'Phase 4 productivity tables are not applied in the database yet (migration 004_create_productivity_modules.sql).',
            },
          };
        }

        const nowMs = Date.now();
        const tasks = (tasksRes.data || []) as StoredTask[];
        const overdueTasks = tasks
          .filter((t) => t.due_at && Date.parse(t.due_at) < nowMs)
          .map((t) => ({ ...t, due_local: formatInTimezone(t.due_at, tz) }));
        const dueWindowTasks = tasks
          .filter(
            (t) =>
              t.due_at &&
              Date.parse(t.due_at) >= Date.parse(startIso) &&
              Date.parse(t.due_at) <= endMs
          )
          .map((t) => ({ ...t, due_local: formatInTimezone(t.due_at, tz) }));
        const unscheduledHighPriority = tasks
          .filter((t) => !t.due_at && (t.priority === 'urgent' || t.priority === 'high'))
          .slice(0, 10);

        const events = expandCalendarEventsInRange(
          (eventsRes.data || []) as StoredCalendarEvent[],
          startIso,
          endIso
        ).map((e) => ({
          id: e.id,
          title: e.title,
          location: e.location,
          all_day: e.all_day,
          recurrence_rule: e.recurrence_rule,
          start_local: formatInTimezone(e.occurrence_start_at, tz),
          end_local: formatInTimezone(e.occurrence_end_at, tz),
        }));

        const reminders = (remRes.data || []).map((r) => ({
          ...r,
          remind_local: formatInTimezone(r.remind_at as string, tz),
        }));

        return {
          output: {
            timezone: tz,
            localToday: dayBounds.localDate,
            localNowTime: dayBounds.localTime,
            overdueTasks,
            upcomingTasks: dueWindowTasks,
            unscheduledHighPriorityTasks: unscheduledHighPriority,
            calendarEvents: events,
            activeReminders: reminders,
          },
          action: {
            tool: 'get_daily_briefing',
            summary: 'Checked today’s schedule, tasks, and reminders',
            entityType: 'briefing',
          },
        };
      }

      case 'list_tasks': {
        const bucket = typeof args.bucket === 'string' ? args.bucket : 'all';
        const limit =
          typeof args.limit === 'number'
            ? Math.min(Math.max(Math.round(args.limit), 1), 40)
            : 25;

        let q = userClient
          .from('user_tasks')
          .select('*')
          .eq('user_id', userId)
          .order('due_at', { ascending: true, nullsFirst: false })
          .limit(80);

        if (bucket === 'completed' || bucket === 'archived') {
          q = q.eq('status', bucket);
        } else if (bucket === 'overdue' || bucket === 'today' || bucket === 'upcoming') {
          q = q.eq('status', 'pending');
        }

        if (
          typeof args.priority === 'string' &&
          ['low', 'medium', 'high', 'urgent'].includes(args.priority)
        ) {
          q = q.eq('priority', args.priority);
        }

        if (typeof args.category === 'string' && args.category.trim()) {
          q = q.eq('category', args.category.trim());
        }

        const { data, error } = await q;
        if (error) {
          if (isMissingProductivityTableError(error)) {
            return {
              output: {
                error:
                  'Phase 4 productivity tables are not applied in the database yet (migration 004_create_productivity_modules.sql).',
              },
            };
          }
          return { output: { error: 'Unable to fetch tasks.' } };
        }

        const nowMs = Date.now();
        const bounds = getUserDayBounds(tz);
        const startMs = Date.parse(bounds.startOfDayIso);
        const endMs = Date.parse(bounds.endOfDayIso);
        const search =
          typeof args.search === 'string' ? args.search.trim().toLowerCase() : '';

        const filtered = ((data || []) as StoredTask[])
          .filter((t) => {
            if (bucket === 'overdue') {
              if (!t.due_at || Date.parse(t.due_at) >= nowMs) return false;
            } else if (bucket === 'today') {
              if (!t.due_at) return false;
              const d = Date.parse(t.due_at);
              if (d < startMs || d > endMs) return false;
            } else if (bucket === 'upcoming') {
              if (!t.due_at || Date.parse(t.due_at) < nowMs) return false;
            }
            if (search) {
              const hay = `${t.title} ${t.description} ${t.category}`.toLowerCase();
              if (!hay.includes(search)) return false;
            }
            return true;
          })
          .slice(0, limit)
          .map((t) => ({
            ...t,
            due_local: formatInTimezone(t.due_at, tz),
          }));

        return {
          output: { count: filtered.length, timezone: tz, tasks: filtered },
        };
      }

      case 'create_task': {
        const title = typeof args.title === 'string' ? args.title.trim().slice(0, 200) : '';
        if (!title) {
          return { output: { saved: false, error: 'Task title is required.' } };
        }

        let dueAt: string | null = null;
        let dueHasTime = false;
        if (typeof args.due_date_local === 'string' && args.due_date_local.trim()) {
          const ymd = parseYmd(args.due_date_local);
          if (!ymd) {
            return {
              output: { saved: false, error: 'Invalid due_date_local format. Expected YYYY-MM-DD.' },
            };
          }
          if (typeof args.due_time_local === 'string' && args.due_time_local.trim()) {
            const hm = parseHm(args.due_time_local);
            if (!hm) {
              return {
                output: { saved: false, error: 'Invalid due_time_local format. Expected HH:MM.' },
              };
            }
            dueAt = zonedDateTimeToUtcIso(ymd.year, ymd.month, ymd.day, hm.hour, hm.minute, tz);
            dueHasTime = true;
          } else {
            dueAt = zonedDateTimeToUtcIso(ymd.year, ymd.month, ymd.day, 23, 59, tz);
            dueHasTime = false;
          }
        }

        const priority =
          typeof args.priority === 'string' &&
          ['low', 'medium', 'high', 'urgent'].includes(args.priority)
            ? args.priority
            : 'medium';
        const recurrence =
          typeof args.recurrence_rule === 'string' &&
          ['none', 'daily', 'weekly', 'monthly'].includes(args.recurrence_rule)
            ? args.recurrence_rule
            : 'none';

        const { data: created, error } = await userClient
          .from('user_tasks')
          .insert({
            user_id: userId,
            title,
            description:
              typeof args.description === 'string' ? args.description.trim().slice(0, 4000) : '',
            priority,
            category:
              typeof args.category === 'string' && args.category.trim()
                ? args.category.trim().slice(0, 60)
                : 'General',
            due_at: dueAt,
            due_has_time: dueHasTime,
            recurrence_rule: recurrence,
            recurrence_interval: 1,
            status: 'pending',
          })
          .select('*')
          .single();

        if (error || !created) {
          if (isMissingProductivityTableError(error)) {
            return {
              output: {
                saved: false,
                error:
                  'Phase 4 productivity tables are not applied in the database yet (migration 004_create_productivity_modules.sql).',
              },
            };
          }
          return { output: { saved: false, error: 'Unable to save task.' } };
        }

        if (
          typeof args.reminder_minutes_before === 'number' &&
          args.reminder_minutes_before >= 0 &&
          created.due_at
        ) {
          const remindMs = Date.parse(created.due_at) - args.reminder_minutes_before * 60 * 1000;
          await userClient.from('user_reminders').insert({
            user_id: userId,
            title: created.title,
            notes: created.description || '',
            remind_at: new Date(remindMs).toISOString(),
            timezone: tz,
            repeat_interval: recurrence,
            status: 'pending',
            task_id: created.id,
            offset_minutes_before: Math.round(args.reminder_minutes_before),
          });
        }

        return {
          output: {
            saved: true,
            task: { ...created, due_local: formatInTimezone(created.due_at, tz) },
          },
          action: {
            tool: 'create_task',
            summary: `Created task "${created.title}"`,
            entityType: 'task',
            entityId: created.id as string,
          },
        };
      }

      case 'update_task': {
        const taskId = typeof args.task_id === 'string' ? args.task_id.trim() : '';
        if (!taskId) return { output: { saved: false, error: 'task_id is required.' } };

        const patch: Record<string, unknown> = {};
        if (typeof args.title === 'string' && args.title.trim()) {
          patch.title = args.title.trim().slice(0, 200);
        }
        if (typeof args.description === 'string') {
          patch.description = args.description.trim().slice(0, 4000);
        }
        if (
          typeof args.priority === 'string' &&
          ['low', 'medium', 'high', 'urgent'].includes(args.priority)
        ) {
          patch.priority = args.priority;
        }
        if (typeof args.category === 'string' && args.category.trim()) {
          patch.category = args.category.trim().slice(0, 60);
        }
        if (
          typeof args.status === 'string' &&
          ['pending', 'completed', 'archived'].includes(args.status)
        ) {
          patch.status = args.status;
          if (args.status === 'completed') patch.completed_at = new Date().toISOString();
          if (args.status === 'archived') patch.archived_at = new Date().toISOString();
        }
        if (typeof args.due_date_local === 'string' && args.due_date_local.trim()) {
          const ymd = parseYmd(args.due_date_local);
          if (ymd) {
            const hm =
              typeof args.due_time_local === 'string' ? parseHm(args.due_time_local) : null;
            patch.due_at = hm
              ? zonedDateTimeToUtcIso(ymd.year, ymd.month, ymd.day, hm.hour, hm.minute, tz)
              : zonedDateTimeToUtcIso(ymd.year, ymd.month, ymd.day, 23, 59, tz);
            patch.due_has_time = Boolean(hm);
          }
        }

        const { data: updated, error } = await userClient
          .from('user_tasks')
          .update(patch)
          .eq('id', taskId)
          .eq('user_id', userId)
          .select('*')
          .maybeSingle();

        if (error || !updated) {
          return { output: { saved: false, error: 'Task not found or could not be updated.' } };
        }

        return {
          output: { saved: true, task: { ...updated, due_local: formatInTimezone(updated.due_at, tz) } },
          action: {
            tool: 'update_task',
            summary: `Updated task "${updated.title}"`,
            entityType: 'task',
            entityId: updated.id as string,
          },
        };
      }

      case 'complete_task': {
        const taskId = typeof args.task_id === 'string' ? args.task_id.trim() : '';
        if (!taskId) return { output: { saved: false, error: 'task_id is required.' } };

        const { data: existing } = await userClient
          .from('user_tasks')
          .select('*')
          .eq('id', taskId)
          .eq('user_id', userId)
          .maybeSingle();

        if (!existing) {
          return { output: { saved: false, error: 'Task not found.' } };
        }

        const nowIso = new Date().toISOString();
        const { data: completed, error } = await userClient
          .from('user_tasks')
          .update({ status: 'completed', completed_at: nowIso })
          .eq('id', taskId)
          .eq('user_id', userId)
          .select('*')
          .single();

        if (error || !completed) {
          return { output: { saved: false, error: 'Unable to complete task.' } };
        }

        let nextRecurringTask: StoredTask | null = null;
        if (existing.recurrence_rule !== 'none' && existing.status !== 'completed') {
          const nextIso = advanceIsoDateByRecurrence(
            existing.due_at || nowIso,
            existing.recurrence_rule as RecurrenceRule,
            existing.recurrence_interval || 1,
            tz
          );
          if (nextIso) {
            const { data: nextRow } = await userClient
              .from('user_tasks')
              .insert({
                user_id: userId,
                title: existing.title,
                description: existing.description,
                priority: existing.priority,
                category: existing.category,
                due_at: nextIso,
                due_has_time: existing.due_has_time,
                recurrence_rule: existing.recurrence_rule,
                recurrence_interval: existing.recurrence_interval || 1,
                status: 'pending',
              })
              .select('*')
              .single();
            if (nextRow) nextRecurringTask = nextRow as StoredTask;
          }
        }

        return {
          output: { saved: true, completedTask: completed, nextRecurringTask },
          action: {
            tool: 'complete_task',
            summary: `Completed task "${completed.title}"`,
            entityType: 'task',
            entityId: completed.id as string,
          },
        };
      }

      case 'delete_or_archive_task': {
        const taskId = typeof args.task_id === 'string' ? args.task_id.trim() : '';
        const action = args.action === 'delete' ? 'delete' : 'archive';
        const confirmed = args.confirmed === true;

        const { data: existing } = await userClient
          .from('user_tasks')
          .select('id, title')
          .eq('id', taskId)
          .eq('user_id', userId)
          .maybeSingle();

        if (!existing) {
          return { output: { saved: false, error: 'Task not found.' } };
        }

        if (!confirmed) {
          return {
            output: {
              saved: false,
              requiresConfirmation: true,
              message: `Ask the user to confirm before ${action === 'delete' ? 'permanently deleting' : 'archiving'} "${existing.title}".`,
              task: existing,
            },
          };
        }

        if (action === 'delete') {
          const { error } = await userClient
            .from('user_tasks')
            .delete()
            .eq('id', taskId)
            .eq('user_id', userId);
          if (error) return { output: { saved: false, error: 'Unable to delete task.' } };
          return {
            output: { saved: true, deletedId: taskId },
            action: {
              tool: 'delete_or_archive_task',
              summary: `Deleted task "${existing.title}"`,
              entityType: 'task',
              entityId: taskId,
            },
          };
        }

        const { data: archived, error } = await userClient
          .from('user_tasks')
          .update({ status: 'archived', archived_at: new Date().toISOString() })
          .eq('id', taskId)
          .eq('user_id', userId)
          .select('*')
          .single();

        if (error || !archived) {
          return { output: { saved: false, error: 'Unable to archive task.' } };
        }

        return {
          output: { saved: true, task: archived },
          action: {
            tool: 'delete_or_archive_task',
            summary: `Archived task "${existing.title}"`,
            entityType: 'task',
            entityId: taskId,
          },
        };
      }

      case 'list_calendar_events': {
        const startYmd = parseYmd(String(args.start_date_local || ''));
        const endYmd = parseYmd(String(args.end_date_local || ''));
        if (!startYmd || !endYmd) {
          return { output: { error: 'Valid YYYY-MM-DD start and end dates are required.' } };
        }
        const startIso = zonedDateTimeToUtcIso(startYmd.year, startYmd.month, startYmd.day, 0, 0, tz);
        const endIso = zonedDateTimeToUtcIso(endYmd.year, endYmd.month, endYmd.day, 23, 59, tz);

        const { data, error } = await userClient
          .from('calendar_events')
          .select('*')
          .eq('user_id', userId)
          .or(
            `and(recurrence_rule.eq.none,end_at.gte.${startIso},start_at.lte.${endIso}),and(recurrence_rule.neq.none,start_at.lte.${endIso})`
          )
          .limit(60);

        if (error) {
          if (isMissingProductivityTableError(error)) {
            return {
              output: {
                error:
                  'Phase 4 productivity tables are not applied in the database yet (migration 004_create_productivity_modules.sql).',
              },
            };
          }
          return { output: { error: 'Unable to load calendar events.' } };
        }

        const events = expandCalendarEventsInRange(
          (data || []) as StoredCalendarEvent[],
          startIso,
          endIso
        ).map((e) => ({
          id: e.id,
          title: e.title,
          description: e.description,
          location: e.location,
          all_day: e.all_day,
          recurrence_rule: e.recurrence_rule,
          start_local: formatInTimezone(e.occurrence_start_at, tz),
          end_local: formatInTimezone(e.occurrence_end_at, tz),
        }));

        return { output: { count: events.length, timezone: tz, events } };
      }

      case 'create_calendar_event': {
        const title = typeof args.title === 'string' ? args.title.trim().slice(0, 200) : '';
        const startYmd = parseYmd(String(args.start_date_local || ''));
        if (!title || !startYmd) {
          return {
            output: {
              saved: false,
              error: 'Event title and valid start_date_local (YYYY-MM-DD) are required.',
            },
          };
        }

        const allDay = args.all_day === true;
        let startIso: string;
        let endIso: string;

        if (allDay) {
          startIso = zonedDateTimeToUtcIso(startYmd.year, startYmd.month, startYmd.day, 0, 0, tz);
          const endYmd =
            typeof args.end_date_local === 'string' ? parseYmd(args.end_date_local) || startYmd : startYmd;
          endIso = zonedDateTimeToUtcIso(endYmd.year, endYmd.month, endYmd.day, 23, 59, tz);
        } else {
          const startHm = parseHm(String(args.start_time_local || ''));
          if (!startHm) {
            return {
              output: {
                saved: false,
                needsClarification: true,
                error: 'Start time (HH:MM) is missing or ambiguous. Ask the user what time the event should start.',
              },
            };
          }
          startIso = zonedDateTimeToUtcIso(
            startYmd.year,
            startYmd.month,
            startYmd.day,
            startHm.hour,
            startHm.minute,
            tz
          );

          const endHm =
            typeof args.end_time_local === 'string' ? parseHm(args.end_time_local) : null;
          const endYmd =
            typeof args.end_date_local === 'string' ? parseYmd(args.end_date_local) : null;

          if (endHm) {
            const targetYmd = endYmd || startYmd;
            endIso = zonedDateTimeToUtcIso(
              targetYmd.year,
              targetYmd.month,
              targetYmd.day,
              endHm.hour,
              endHm.minute,
              tz
            );
          } else {
            endIso = new Date(Date.parse(startIso) + 60 * 60 * 1000).toISOString();
          }
        }

        if (Date.parse(endIso) < Date.parse(startIso)) {
          endIso = new Date(Date.parse(startIso) + 60 * 60 * 1000).toISOString();
        }

        const recurrence =
          typeof args.recurrence_rule === 'string' &&
          ['none', 'daily', 'weekly', 'monthly'].includes(args.recurrence_rule)
            ? args.recurrence_rule
            : 'none';

        const { data: created, error } = await userClient
          .from('calendar_events')
          .insert({
            user_id: userId,
            title,
            description:
              typeof args.description === 'string' ? args.description.trim().slice(0, 4000) : '',
            location: typeof args.location === 'string' ? args.location.trim().slice(0, 240) : '',
            start_at: startIso,
            end_at: endIso,
            all_day: allDay,
            timezone: tz,
            recurrence_rule: recurrence,
            linked_task_id:
              typeof args.linked_task_id === 'string' && args.linked_task_id.trim()
                ? args.linked_task_id.trim()
                : null,
            reminder_minutes_before:
              typeof args.reminder_minutes_before === 'number' &&
              args.reminder_minutes_before >= 0
                ? Math.round(args.reminder_minutes_before)
                : 15,
          })
          .select('*')
          .single();

        if (error || !created) {
          if (isMissingProductivityTableError(error)) {
            return {
              output: {
                saved: false,
                error:
                  'Phase 4 productivity tables are not applied in the database yet (migration 004_create_productivity_modules.sql).',
              },
            };
          }
          return { output: { saved: false, error: 'Unable to save calendar event.' } };
        }

        return {
          output: {
            saved: true,
            event: {
              ...created,
              start_local: formatInTimezone(created.start_at, tz),
              end_local: formatInTimezone(created.end_at, tz),
            },
          },
          action: {
            tool: 'create_calendar_event',
            summary: `Scheduled "${created.title}"`,
            entityType: 'event',
            entityId: created.id as string,
          },
        };
      }

      case 'delete_calendar_event': {
        const eventId = typeof args.event_id === 'string' ? args.event_id.trim() : '';
        const confirmed = args.confirmed === true;

        const { data: existing } = await userClient
          .from('calendar_events')
          .select('id, title')
          .eq('id', eventId)
          .eq('user_id', userId)
          .maybeSingle();

        if (!existing) return { output: { saved: false, error: 'Event not found.' } };

        if (!confirmed) {
          return {
            output: {
              saved: false,
              requiresConfirmation: true,
              message: `Ask the user to confirm before deleting calendar event "${existing.title}".`,
              event: existing,
            },
          };
        }

        const { error } = await userClient
          .from('calendar_events')
          .delete()
          .eq('id', eventId)
          .eq('user_id', userId);
        if (error) return { output: { saved: false, error: 'Unable to delete event.' } };

        return {
          output: { saved: true, deletedId: eventId },
          action: {
            tool: 'delete_calendar_event',
            summary: `Deleted event "${existing.title}"`,
            entityType: 'event',
            entityId: eventId,
          },
        };
      }

      case 'list_reminders': {
        const status = typeof args.status === 'string' ? args.status : 'active';
        let q = userClient
          .from('user_reminders')
          .select('*')
          .eq('user_id', userId)
          .order('remind_at', { ascending: true })
          .limit(30);

        if (status === 'active') {
          q = q.in('status', ['pending', 'snoozed']);
        } else if (['pending', 'snoozed', 'delivered', 'completed'].includes(status)) {
          q = q.eq('status', status);
        }

        const { data, error } = await q;
        if (error) {
          if (isMissingProductivityTableError(error)) {
            return {
              output: {
                error:
                  'Phase 4 productivity tables are not applied in the database yet (migration 004_create_productivity_modules.sql).',
              },
            };
          }
          return { output: { error: 'Unable to fetch reminders.' } };
        }

        const reminders = ((data || []) as StoredReminder[]).map((r) => ({
          ...r,
          remind_local: formatInTimezone(r.remind_at, tz),
        }));

        return { output: { count: reminders.length, timezone: tz, reminders } };
      }

      case 'create_reminder': {
        const title = typeof args.title === 'string' ? args.title.trim().slice(0, 200) : '';
        const ymd = parseYmd(String(args.remind_date_local || ''));
        const hm = parseHm(String(args.remind_time_local || ''));

        if (!title || !ymd || !hm) {
          return {
            output: {
              saved: false,
              needsClarification: true,
              error:
                'A clear title, date (YYYY-MM-DD), and time (HH:MM) are required before saving a reminder. Ask the user for any missing detail.',
            },
          };
        }

        const remindIso = zonedDateTimeToUtcIso(ymd.year, ymd.month, ymd.day, hm.hour, hm.minute, tz);
        const repeat =
          typeof args.repeat_interval === 'string' &&
          ['none', 'daily', 'weekly', 'monthly'].includes(args.repeat_interval)
            ? args.repeat_interval
            : 'none';

        const { data: created, error } = await userClient
          .from('user_reminders')
          .insert({
            user_id: userId,
            title,
            notes: typeof args.notes === 'string' ? args.notes.trim().slice(0, 2000) : '',
            remind_at: remindIso,
            timezone: tz,
            repeat_interval: repeat,
            status: 'pending',
            task_id:
              typeof args.task_id === 'string' && args.task_id.trim()
                ? args.task_id.trim()
                : null,
            event_id:
              typeof args.event_id === 'string' && args.event_id.trim()
                ? args.event_id.trim()
                : null,
          })
          .select('*')
          .single();

        if (error || !created) {
          if (isMissingProductivityTableError(error)) {
            return {
              output: {
                saved: false,
                error:
                  'Phase 4 productivity tables are not applied in the database yet (migration 004_create_productivity_modules.sql).',
              },
            };
          }
          return { output: { saved: false, error: 'Unable to save reminder.' } };
        }

        return {
          output: {
            saved: true,
            reminder: {
              ...created,
              remind_local: formatInTimezone(created.remind_at, tz),
            },
          },
          action: {
            tool: 'create_reminder',
            summary: `Set reminder "${created.title}"`,
            entityType: 'reminder',
            entityId: created.id as string,
          },
        };
      }

      case 'snooze_or_complete_reminder': {
        const reminderId = typeof args.reminder_id === 'string' ? args.reminder_id.trim() : '';
        if (!reminderId) return { output: { saved: false, error: 'reminder_id is required.' } };

        if (args.action === 'complete') {
          const { data: updated, error } = await userClient
            .from('user_reminders')
            .update({
              status: 'completed',
              completed_at: new Date().toISOString(),
              snoozed_until: null,
            })
            .eq('id', reminderId)
            .eq('user_id', userId)
            .select('*')
            .maybeSingle();

          if (error || !updated) {
            return { output: { saved: false, error: 'Reminder not found.' } };
          }
          return {
            output: { saved: true, reminder: updated },
            action: {
              tool: 'snooze_or_complete_reminder',
              summary: `Completed reminder "${updated.title}"`,
              entityType: 'reminder',
              entityId: updated.id as string,
            },
          };
        }

        const minutes =
          typeof args.snooze_minutes === 'number' && args.snooze_minutes > 0
            ? Math.min(Math.round(args.snooze_minutes), 10080)
            : 15;
        const targetIso = new Date(Date.now() + minutes * 60 * 1000).toISOString();

        const { data: snoozed, error } = await userClient
          .from('user_reminders')
          .update({
            status: 'snoozed',
            snoozed_until: targetIso,
            remind_at: targetIso,
          })
          .eq('id', reminderId)
          .eq('user_id', userId)
          .select('*')
          .maybeSingle();

        if (error || !snoozed) {
          return { output: { saved: false, error: 'Reminder not found.' } };
        }

        return {
          output: {
            saved: true,
            reminder: { ...snoozed, remind_local: formatInTimezone(snoozed.remind_at, tz) },
          },
          action: {
            tool: 'snooze_or_complete_reminder',
            summary: `Snoozed reminder "${snoozed.title}"`,
            entityType: 'reminder',
            entityId: snoozed.id as string,
          },
        };
      }

      default:
        return { output: { error: `Unknown productivity tool: ${params.name}` } };
    }
  } catch {
    return { output: { error: 'Tool execution failed unexpectedly.' } };
  }
}
