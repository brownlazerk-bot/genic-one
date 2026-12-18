import type { SupabaseClient } from '@supabase/supabase-js';

export type RecurrenceRule = 'none' | 'daily' | 'weekly' | 'monthly';

export interface StoredTask {
  id: string;
  user_id: string;
  title: string;
  description: string;
  status: 'pending' | 'completed' | 'archived';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  category: string;
  due_at: string | null;
  due_has_time: boolean;
  recurrence_rule: RecurrenceRule;
  recurrence_interval: number;
  completed_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredCalendarEvent {
  id: string;
  user_id: string;
  title: string;
  description: string;
  location: string;
  start_at: string;
  end_at: string;
  all_day: boolean;
  timezone: string;
  recurrence_rule: RecurrenceRule;
  recurrence_until: string | null;
  linked_task_id: string | null;
  reminder_minutes_before: number | null;
  created_at: string;
  updated_at: string;
}

export interface CalendarOccurrence extends StoredCalendarEvent {
  occurrence_id: string;
  occurrence_start_at: string;
  occurrence_end_at: string;
  linked_task?: Pick<StoredTask, 'id' | 'title' | 'status' | 'priority'> | null;
}

export interface StoredReminder {
  id: string;
  user_id: string;
  title: string;
  notes: string;
  remind_at: string;
  timezone: string;
  repeat_interval: RecurrenceRule;
  status: 'pending' | 'snoozed' | 'delivered' | 'completed';
  snoozed_until: string | null;
  task_id: string | null;
  event_id: string | null;
  offset_minutes_before: number | null;
  last_delivered_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredNotification {
  id: string;
  user_id: string;
  kind: 'task_reminder' | 'event_reminder' | 'reminder' | 'system';
  title: string;
  body: string;
  is_read: boolean;
  read_at: string | null;
  source_type: 'task' | 'event' | 'reminder' | 'system';
  source_id: string | null;
  dedupe_key: string | null;
  scheduled_for: string | null;
  delivered_at: string;
  created_at: string;
  updated_at: string;
}

export function isMissingProductivityTableError(error: { code?: string } | null): boolean {
  return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01'));
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getSafeTimezone(tz?: string | null): string {
  const candidate = (tz || '').trim();
  if (candidate && isValidTimezone(candidate)) return candidate;
  return 'Africa/Kigali';
}

export function getZonedParts(date: Date, timezone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const tz = getSafeTimezone(timezone);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value || '0');

  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') === 24 ? 0 : get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

export function zonedDateTimeToUtcIso(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timezone: string
): string {
  const tz = getSafeTimezone(timezone);
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  const tzDateStr = utcGuess.toLocaleString('en-US', { timeZone: tz });
  const utcDateStr = utcGuess.toLocaleString('en-US', { timeZone: 'UTC' });
  const offsetMs = new Date(tzDateStr).getTime() - new Date(utcDateStr).getTime();
  return new Date(utcGuess.getTime() - offsetMs).toISOString();
}

export function getUserDayBounds(
  timezone: string,
  referenceDate: Date = new Date()
): {
  localDate: string;
  localTime: string;
  startOfDayIso: string;
  endOfDayIso: string;
  timezone: string;
} {
  const tz = getSafeTimezone(timezone);
  const p = getZonedParts(referenceDate, tz);
  const pad = (n: number) => String(n).padStart(2, '0');
  const localDate = `${p.year}-${pad(p.month)}-${pad(p.day)}`;
  const localTime = `${pad(p.hour)}:${pad(p.minute)}`;
  const startOfDayIso = zonedDateTimeToUtcIso(p.year, p.month, p.day, 0, 0, tz);
  const startMs = Date.parse(startOfDayIso);
  const nextDayRef = new Date(startMs + 24 * 60 * 60 * 1000);
  const nextParts = getZonedParts(nextDayRef, tz);
  const nextStartIso = zonedDateTimeToUtcIso(
    nextParts.year,
    nextParts.month,
    nextParts.day,
    0,
    0,
    tz
  );
  const endOfDayIso = new Date(Date.parse(nextStartIso) - 1).toISOString();

  return { localDate, localTime, startOfDayIso, endOfDayIso, timezone: tz };
}

export function advanceIsoDateByRecurrence(
  isoDate: string,
  rule: RecurrenceRule,
  interval = 1,
  timezone = 'UTC'
): string | null {
  if (rule === 'none') return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;

  const step = Math.max(1, Math.min(interval, 365));
  const tz = getSafeTimezone(timezone);
  const p = getZonedParts(parsed, tz);

  if (rule === 'daily') {
    const next = new Date(Date.UTC(p.year, p.month - 1, p.day + step, p.hour, p.minute, 0));
    return zonedDateTimeToUtcIso(
      next.getUTCFullYear(),
      next.getUTCMonth() + 1,
      next.getUTCDate(),
      p.hour,
      p.minute,
      tz
    );
  }

  if (rule === 'weekly') {
    const next = new Date(Date.UTC(p.year, p.month - 1, p.day + step * 7, p.hour, p.minute, 0));
    return zonedDateTimeToUtcIso(
      next.getUTCFullYear(),
      next.getUTCMonth() + 1,
      next.getUTCDate(),
      p.hour,
      p.minute,
      tz
    );
  }

  // Monthly with safe end-of-month clamping
  const targetTotalMonths = p.year * 12 + (p.month - 1) + step;
  const targetYear = Math.floor(targetTotalMonths / 12);
  const targetMonthIndex = targetTotalMonths % 12;
  const maxDayInMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(p.day, maxDayInMonth);
  return zonedDateTimeToUtcIso(
    targetYear,
    targetMonthIndex + 1,
    clampedDay,
    p.hour,
    p.minute,
    tz
  );
}

export function expandCalendarEventsInRange(
  events: StoredCalendarEvent[],
  rangeStartIso: string,
  rangeEndIso: string,
  taskMap?: Map<string, Pick<StoredTask, 'id' | 'title' | 'status' | 'priority'>>
): CalendarOccurrence[] {
  const rangeStartMs = Date.parse(rangeStartIso);
  const rangeEndMs = Date.parse(rangeEndIso);
  if (Number.isNaN(rangeStartMs) || Number.isNaN(rangeEndMs)) return [];

  const occurrences: CalendarOccurrence[] = [];

  for (const event of events) {
    const baseStartMs = Date.parse(event.start_at);
    const baseEndMs = Date.parse(event.end_at);
    if (Number.isNaN(baseStartMs) || Number.isNaN(baseEndMs)) continue;

    const durationMs = Math.max(0, baseEndMs - baseStartMs);
    const linkedTask =
      event.linked_task_id && taskMap ? taskMap.get(event.linked_task_id) || null : null;

    if (event.recurrence_rule === 'none') {
      if (baseEndMs >= rangeStartMs && baseStartMs <= rangeEndMs) {
        occurrences.push({
          ...event,
          occurrence_id: `${event.id}:${event.start_at}`,
          occurrence_start_at: event.start_at,
          occurrence_end_at: event.end_at,
          linked_task: linkedTask,
        });
      }
      continue;
    }

    const untilMs = event.recurrence_until
      ? Math.min(Date.parse(event.recurrence_until), rangeEndMs)
      : rangeEndMs;

    let cursorIso: string | null = event.start_at;
    let safetyCounter = 0;

    while (cursorIso && safetyCounter < 180) {
      safetyCounter += 1;
      const cursorStartMs = Date.parse(cursorIso);
      if (cursorStartMs > untilMs || cursorStartMs > rangeEndMs) break;
      const cursorEndMs = cursorStartMs + durationMs;

      if (cursorEndMs >= rangeStartMs && cursorStartMs <= rangeEndMs) {
        occurrences.push({
          ...event,
          occurrence_id: `${event.id}:${cursorIso}`,
          occurrence_start_at: cursorIso,
          occurrence_end_at: new Date(cursorEndMs).toISOString(),
          linked_task: linkedTask,
        });
      }

      cursorIso = advanceIsoDateByRecurrence(
        cursorIso,
        event.recurrence_rule,
        1,
        event.timezone
      );
    }
  }

  occurrences.sort(
    (a, b) => Date.parse(a.occurrence_start_at) - Date.parse(b.occurrence_start_at)
  );
  return occurrences;
}

interface NotificationPrefFlags {
  task_reminders: boolean;
  event_reminders: boolean;
  reminder_notifications: boolean;
}

function resolveNotificationFlags(raw: unknown): NotificationPrefFlags {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    task_reminders: obj.task_reminders !== false,
    event_reminders: obj.event_reminders !== false,
    reminder_notifications: obj.reminder_notifications !== false,
  };
}

function formatReadableLocalTime(iso: string, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: getSafeTimezone(timezone),
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

async function processDueRemindersForRows(
  client: SupabaseClient,
  reminders: StoredReminder[],
  prefsByUser: Map<string, NotificationPrefFlags>,
  now: Date
): Promise<{ deliveredCount: number }> {
  let deliveredCount = 0;
  const nowIso = now.toISOString();

  for (const reminder of reminders) {
    const prefs = prefsByUser.get(reminder.user_id) || {
      task_reminders: true,
      event_reminders: true,
      reminder_notifications: true,
    };

    const effectiveTriggerIso =
      reminder.status === 'snoozed' && reminder.snoozed_until
        ? reminder.snoozed_until
        : reminder.remind_at;

    const triggerMs = Date.parse(effectiveTriggerIso);
    if (Number.isNaN(triggerMs) || triggerMs > now.getTime()) {
      continue;
    }

    const kind: StoredNotification['kind'] = reminder.task_id
      ? 'task_reminder'
      : reminder.event_id
        ? 'event_reminder'
        : 'reminder';

    const shouldNotify =
      kind === 'task_reminder'
        ? prefs.task_reminders
        : kind === 'event_reminder'
          ? prefs.event_reminders
          : prefs.reminder_notifications;

    if (shouldNotify) {
      const dedupeKey = `rem:${reminder.id}:${effectiveTriggerIso}`;
      const timeLabel = formatReadableLocalTime(effectiveTriggerIso, reminder.timezone);
      const bodyText = reminder.notes?.trim()
        ? `${reminder.notes.trim()} (${timeLabel})`
        : timeLabel;

      const { error: notifErr } = await client
        .from('user_notifications')
        .upsert(
          {
            user_id: reminder.user_id,
            kind,
            title: reminder.title,
            body: bodyText.slice(0, 1800),
            is_read: false,
            source_type: reminder.task_id ? 'task' : reminder.event_id ? 'event' : 'reminder',
            source_id: reminder.task_id || reminder.event_id || reminder.id,
            dedupe_key: dedupeKey,
            scheduled_for: effectiveTriggerIso,
            delivered_at: nowIso,
          },
          { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true }
        );

      if (!notifErr) {
        deliveredCount += 1;
      }
    }

    if (reminder.repeat_interval !== 'none') {
      // Advance recurring reminder to next future occurrence after now
      let nextIso = advanceIsoDateByRecurrence(
        reminder.remind_at,
        reminder.repeat_interval,
        1,
        reminder.timezone
      );
      let guard = 0;
      while (nextIso && Date.parse(nextIso) <= now.getTime() && guard < 60) {
        guard += 1;
        nextIso = advanceIsoDateByRecurrence(
          nextIso,
          reminder.repeat_interval,
          1,
          reminder.timezone
        );
      }

      if (nextIso) {
        await client
          .from('user_reminders')
          .update({
            remind_at: nextIso,
            status: 'pending',
            snoozed_until: null,
            last_delivered_at: nowIso,
          })
          .eq('id', reminder.id)
          .eq('user_id', reminder.user_id);
      }
    } else {
      await client
        .from('user_reminders')
        .update({
          status: 'delivered',
          snoozed_until: null,
          last_delivered_at: nowIso,
        })
        .eq('id', reminder.id)
        .eq('user_id', reminder.user_id);
    }
  }

  return { deliveredCount };
}

async function processUpcomingEventAlerts(
  client: SupabaseClient,
  events: StoredCalendarEvent[],
  prefsByUser: Map<string, NotificationPrefFlags>,
  now: Date
): Promise<{ deliveredCount: number }> {
  let deliveredCount = 0;
  const nowMs = now.getTime();
  const lookbackStartIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const lookaheadEndIso = new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();

  const occurrences = expandCalendarEventsInRange(events, lookbackStartIso, lookaheadEndIso);
  const nowIso = now.toISOString();

  for (const occ of occurrences) {
    if (occ.reminder_minutes_before === null || occ.reminder_minutes_before === undefined) {
      continue;
    }

    const prefs = prefsByUser.get(occ.user_id) || {
      task_reminders: true,
      event_reminders: true,
      reminder_notifications: true,
    };
    if (!prefs.event_reminders) continue;

    const startMs = Date.parse(occ.occurrence_start_at);
    const notifyAtMs = startMs - occ.reminder_minutes_before * 60 * 1000;

    // Trigger only when inside [notifyAt, start + 15m] so ancient events do not spam
    if (nowMs >= notifyAtMs && nowMs <= startMs + 15 * 60 * 1000) {
      const dedupeKey = `evt:${occ.id}:${occ.occurrence_start_at}:${occ.reminder_minutes_before}`;
      const whenStr = formatReadableLocalTime(occ.occurrence_start_at, occ.timezone);
      const locationSuffix = occ.location ? ` · ${occ.location}` : '';

      const { error } = await client
        .from('user_notifications')
        .upsert(
          {
            user_id: occ.user_id,
            kind: 'event_reminder',
            title: occ.title,
            body: `${whenStr}${locationSuffix}`.slice(0, 1800),
            is_read: false,
            source_type: 'event',
            source_id: occ.id,
            dedupe_key: dedupeKey,
            scheduled_for: new Date(notifyAtMs).toISOString(),
            delivered_at: nowIso,
          },
          { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true }
        );

      if (!error) {
        deliveredCount += 1;
      }
    }
  }

  return { deliveredCount };
}

export async function syncDueNotificationsForUser(
  userClient: SupabaseClient,
  userId: string
): Promise<{ deliveredCount: number }> {
  const now = new Date();
  const nowIso = now.toISOString();

  const [profileRes, remRes, evtRes] = await Promise.all([
    userClient
      .from('user_profiles')
      .select('notification_preferences')
      .eq('id', userId)
      .maybeSingle(),
    userClient
      .from('user_reminders')
      .select('*')
      .eq('user_id', userId)
      .in('status', ['pending', 'snoozed'])
      .or(`and(status.eq.pending,remind_at.lte.${nowIso}),and(status.eq.snoozed,snoozed_until.lte.${nowIso})`)
      .limit(50),
    userClient
      .from('calendar_events')
      .select('*')
      .eq('user_id', userId)
      .not('reminder_minutes_before', 'is', null)
      .limit(50),
  ]);

  if (remRes.error && isMissingProductivityTableError(remRes.error)) {
    return { deliveredCount: 0 };
  }

  const prefsByUser = new Map<string, NotificationPrefFlags>();
  prefsByUser.set(userId, resolveNotificationFlags(profileRes.data?.notification_preferences));

  const remResult = await processDueRemindersForRows(
    userClient,
    (remRes.data || []) as StoredReminder[],
    prefsByUser,
    now
  );

  const evtResult = await processUpcomingEventAlerts(
    userClient,
    (evtRes.data || []) as StoredCalendarEvent[],
    prefsByUser,
    now
  );

  return { deliveredCount: remResult.deliveredCount + evtResult.deliveredCount };
}

export async function syncAllDueNotificationsCron(
  adminClient: SupabaseClient
): Promise<{ remindersProcessed: number; eventsScanned: number; deliveredCount: number }> {
  const now = new Date();
  const nowIso = now.toISOString();

  const [remRes, evtRes] = await Promise.all([
    adminClient
      .from('user_reminders')
      .select('*')
      .in('status', ['pending', 'snoozed'])
      .or(`and(status.eq.pending,remind_at.lte.${nowIso}),and(status.eq.snoozed,snoozed_until.lte.${nowIso})`)
      .limit(250),
    adminClient
      .from('calendar_events')
      .select('*')
      .not('reminder_minutes_before', 'is', null)
      .limit(250),
  ]);

  const reminders = (remRes.data || []) as StoredReminder[];
  const events = (evtRes.data || []) as StoredCalendarEvent[];

  const userIds = Array.from(
    new Set([...reminders.map((r) => r.user_id), ...events.map((e) => e.user_id)])
  );

  const prefsByUser = new Map<string, NotificationPrefFlags>();
  if (userIds.length > 0) {
    const { data: profiles } = await adminClient
      .from('user_profiles')
      .select('id, notification_preferences')
      .in('id', userIds);

    for (const p of profiles || []) {
      prefsByUser.set(p.id as string, resolveNotificationFlags(p.notification_preferences));
    }
  }

  const remResult = await processDueRemindersForRows(adminClient, reminders, prefsByUser, now);
  const evtResult = await processUpcomingEventAlerts(adminClient, events, prefsByUser, now);

  return {
    remindersProcessed: reminders.length,
    eventsScanned: events.length,
    deliveredCount: remResult.deliveredCount + evtResult.deliveredCount,
  };
}
