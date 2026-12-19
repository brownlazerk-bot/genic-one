import type {
  CalendarEvent,
  CalendarEventsResponse,
  NotificationsResponse,
  RecurrenceRule,
  ReminderStatus,
  TaskBucket,
  TaskPriority,
  TaskStatus,
  TasksListResponse,
  UserNotification,
  UserReminder,
  UserTask,
} from '../types/productivity';

async function parseJsonOrThrow<T>(response: Response, fallback: string): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!response.ok) {
    throw new Error(body.error || fallback);
  }
  return body;
}

// ---------------------------------------------------------------------------
// Tasks API
// ---------------------------------------------------------------------------
export async function fetchTasks(
  accessToken: string,
  params?: {
    bucket?: TaskBucket;
    priority?: TaskPriority | 'all';
    category?: string;
    search?: string;
    date?: string;
  }
): Promise<TasksListResponse> {
  const qs = new URLSearchParams();
  if (params?.bucket && params.bucket !== 'all') qs.set('bucket', params.bucket);
  if (params?.priority && params.priority !== 'all') qs.set('priority', params.priority);
  if (params?.category && params.category !== 'all') qs.set('category', params.category);
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.date) qs.set('date', params.date);

  const queryStr = qs.toString();
  const response = await fetch(`/api/tasks${queryStr ? `?${queryStr}` : ''}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  return parseJsonOrThrow<TasksListResponse>(response, 'Unable to load tasks.');
}

export async function createTask(
  accessToken: string,
  payload: {
    title: string;
    description?: string;
    priority?: TaskPriority;
    category?: string;
    due_at?: string | null;
    due_has_time?: boolean;
    recurrence_rule?: RecurrenceRule;
    recurrence_interval?: number;
    reminder_minutes_before?: number | null;
  }
): Promise<UserTask> {
  const response = await fetch('/api/tasks', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });

  const data = await parseJsonOrThrow<{ task: UserTask }>(response, 'Unable to create task.');
  return data.task;
}

export async function updateTask(
  accessToken: string,
  taskId: string,
  payload: {
    title?: string;
    description?: string;
    priority?: TaskPriority;
    category?: string;
    due_at?: string | null;
    due_has_time?: boolean;
    recurrence_rule?: RecurrenceRule;
    recurrence_interval?: number;
    status?: TaskStatus;
  }
): Promise<UserTask> {
  const response = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });

  const data = await parseJsonOrThrow<{ task: UserTask }>(response, 'Unable to update task.');
  return data.task;
}

export async function completeTask(
  accessToken: string,
  taskId: string
): Promise<{ task: UserTask; nextRecurringTask: UserTask | null }> {
  const response = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/complete`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  return parseJsonOrThrow<{ task: UserTask; nextRecurringTask: UserTask | null }>(
    response,
    'Unable to complete task.'
  );
}

export async function archiveTask(accessToken: string, taskId: string): Promise<UserTask> {
  const response = await fetch(`/api/tasks/${encodeURIComponent(taskId)}/archive`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  const data = await parseJsonOrThrow<{ task: UserTask }>(response, 'Unable to archive task.');
  return data.task;
}

export async function deleteTask(accessToken: string, taskId: string): Promise<string> {
  const response = await fetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  const data = await parseJsonOrThrow<{ deletedId: string }>(response, 'Unable to delete task.');
  return data.deletedId;
}

// ---------------------------------------------------------------------------
// Calendar API
// ---------------------------------------------------------------------------
export async function fetchCalendarEvents(
  accessToken: string,
  params: { startIso: string; endIso: string }
): Promise<CalendarEventsResponse> {
  const qs = new URLSearchParams({
    start: params.startIso,
    end: params.endIso,
  });

  const response = await fetch(`/api/calendar?${qs.toString()}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  return parseJsonOrThrow<CalendarEventsResponse>(
    response,
    'Unable to load calendar events.'
  );
}

export async function createCalendarEvent(
  accessToken: string,
  payload: {
    title: string;
    description?: string;
    location?: string;
    start_at: string;
    end_at: string;
    all_day?: boolean;
    timezone?: string;
    recurrence_rule?: RecurrenceRule;
    recurrence_until?: string | null;
    linked_task_id?: string | null;
    reminder_minutes_before?: number | null;
  }
): Promise<CalendarEvent> {
  const response = await fetch('/api/calendar', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });

  const data = await parseJsonOrThrow<{ event: CalendarEvent }>(
    response,
    'Unable to create calendar event.'
  );
  return data.event;
}

export async function updateCalendarEvent(
  accessToken: string,
  eventId: string,
  payload: Partial<{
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
  }>
): Promise<CalendarEvent> {
  const response = await fetch(`/api/calendar/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });

  const data = await parseJsonOrThrow<{ event: CalendarEvent }>(
    response,
    'Unable to update calendar event.'
  );
  return data.event;
}

export async function deleteCalendarEvent(
  accessToken: string,
  eventId: string
): Promise<string> {
  const response = await fetch(`/api/calendar/${encodeURIComponent(eventId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  const data = await parseJsonOrThrow<{ deletedId: string }>(
    response,
    'Unable to delete calendar event.'
  );
  return data.deletedId;
}

// ---------------------------------------------------------------------------
// Reminders API
// ---------------------------------------------------------------------------
export async function fetchReminders(
  accessToken: string,
  status?: ReminderStatus | 'all'
): Promise<UserReminder[]> {
  const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
  const response = await fetch(`/api/reminders${qs}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  const data = await parseJsonOrThrow<{ reminders: UserReminder[] }>(
    response,
    'Unable to load reminders.'
  );
  return data.reminders;
}

export async function createReminder(
  accessToken: string,
  payload: {
    title: string;
    notes?: string;
    remind_at: string;
    timezone?: string;
    repeat_interval?: RecurrenceRule;
    task_id?: string | null;
    event_id?: string | null;
    offset_minutes_before?: number | null;
  }
): Promise<UserReminder> {
  const response = await fetch('/api/reminders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });

  const data = await parseJsonOrThrow<{ reminder: UserReminder }>(
    response,
    'Unable to create reminder.'
  );
  return data.reminder;
}

export async function updateReminder(
  accessToken: string,
  reminderId: string,
  payload: Partial<{
    title: string;
    notes: string;
    remind_at: string;
    timezone: string;
    repeat_interval: RecurrenceRule;
    status: ReminderStatus;
  }>
): Promise<UserReminder> {
  const response = await fetch(`/api/reminders/${encodeURIComponent(reminderId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });

  const data = await parseJsonOrThrow<{ reminder: UserReminder }>(
    response,
    'Unable to update reminder.'
  );
  return data.reminder;
}

export async function snoozeReminder(
  accessToken: string,
  reminderId: string,
  payload: { minutes?: number; until?: string }
): Promise<UserReminder> {
  const response = await fetch(`/api/reminders/${encodeURIComponent(reminderId)}/snooze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });

  const data = await parseJsonOrThrow<{ reminder: UserReminder }>(
    response,
    'Unable to snooze reminder.'
  );
  return data.reminder;
}

export async function completeReminder(
  accessToken: string,
  reminderId: string
): Promise<UserReminder> {
  const response = await fetch(`/api/reminders/${encodeURIComponent(reminderId)}/complete`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  const data = await parseJsonOrThrow<{ reminder: UserReminder }>(
    response,
    'Unable to complete reminder.'
  );
  return data.reminder;
}

export async function deleteReminder(accessToken: string, reminderId: string): Promise<string> {
  const response = await fetch(`/api/reminders/${encodeURIComponent(reminderId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  const data = await parseJsonOrThrow<{ deletedId: string }>(
    response,
    'Unable to delete reminder.'
  );
  return data.deletedId;
}

// ---------------------------------------------------------------------------
// Notifications API
// ---------------------------------------------------------------------------
export async function fetchNotifications(
  accessToken: string,
  filter?:
    | 'all'
    | 'unread'
    | 'task_reminder'
    | 'event_reminder'
    | 'reminder'
    | 'finance'
    | 'finance_bill'
    | 'budget_alert'
    | 'debt_reminder'
): Promise<NotificationsResponse> {
  const qs = filter && filter !== 'all' ? `?filter=${encodeURIComponent(filter)}` : '';
  const response = await fetch(`/api/notifications${qs}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  return parseJsonOrThrow<NotificationsResponse>(
    response,
    'Unable to load notifications.'
  );
}

export async function syncNotifications(
  accessToken: string
): Promise<{ unreadCount: number; newlyDelivered: number }> {
  const response = await fetch('/api/notifications/sync', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  return parseJsonOrThrow<{ unreadCount: number; newlyDelivered: number }>(
    response,
    'Unable to sync notifications.'
  );
}

export async function markNotificationRead(
  accessToken: string,
  notificationId: string,
  isRead = true
): Promise<UserNotification> {
  const response = await fetch(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify({ is_read: isRead }),
  });

  const data = await parseJsonOrThrow<{ notification: UserNotification }>(
    response,
    'Unable to update notification.'
  );
  return data.notification;
}

export async function markAllNotificationsRead(
  accessToken: string
): Promise<{ unreadCount: number }> {
  const response = await fetch('/api/notifications/read-all', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  return parseJsonOrThrow<{ unreadCount: number }>(
    response,
    'Unable to mark notifications as read.'
  );
}

export async function deleteNotification(
  accessToken: string,
  notificationId: string
): Promise<string> {
  const response = await fetch(`/api/notifications/${encodeURIComponent(notificationId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });

  const data = await parseJsonOrThrow<{ deletedId: string }>(
    response,
    'Unable to delete notification.'
  );
  return data.deletedId;
}
