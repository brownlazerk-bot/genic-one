export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'pending' | 'completed' | 'archived';
export type TaskBucket = 'all' | 'today' | 'upcoming' | 'overdue' | 'completed' | 'archived';
export type RecurrenceRule = 'none' | 'daily' | 'weekly' | 'monthly';

export interface UserTask {
  id: string;
  user_id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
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

export interface TaskCounts {
  pending: number;
  overdue: number;
  today: number;
  upcoming: number;
  completed: number;
  archived: number;
}

export interface TasksListResponse {
  tasks: UserTask[];
  categories: string[];
  counts: TaskCounts;
  timezone: string;
}

export interface CalendarEvent {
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

export interface CalendarOccurrence extends CalendarEvent {
  occurrence_id: string;
  occurrence_start_at: string;
  occurrence_end_at: string;
  linked_task?: Pick<UserTask, 'id' | 'title' | 'status' | 'priority'> | null;
}

export interface CalendarEventsResponse {
  events: CalendarOccurrence[];
  baseEvents: CalendarEvent[];
  timezone: string;
  rangeStart: string;
  rangeEnd: string;
}

export type ReminderStatus = 'pending' | 'snoozed' | 'delivered' | 'completed';

export interface UserReminder {
  id: string;
  user_id: string;
  title: string;
  notes: string;
  remind_at: string;
  timezone: string;
  repeat_interval: RecurrenceRule;
  status: ReminderStatus;
  snoozed_until: string | null;
  task_id: string | null;
  event_id: string | null;
  offset_minutes_before: number | null;
  last_delivered_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export type NotificationKind =
  | 'task_reminder'
  | 'event_reminder'
  | 'reminder'
  | 'system'
  | 'finance_bill'
  | 'budget_alert'
  | 'debt_reminder';

export interface UserNotification {
  id: string;
  user_id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  is_read: boolean;
  read_at: string | null;
  source_type:
    | 'task'
    | 'event'
    | 'reminder'
    | 'system'
    | 'finance_recurring'
    | 'finance_budget'
    | 'finance_debt';
  source_id: string | null;
  dedupe_key: string | null;
  scheduled_for: string | null;
  delivered_at: string;
  created_at: string;
  updated_at: string;
}

export interface NotificationsResponse {
  notifications: UserNotification[];
  unreadCount: number;
  newlyDelivered: number;
}
