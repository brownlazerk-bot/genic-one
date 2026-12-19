export type GoalCategory =
  | 'Personal'
  | 'Career'
  | 'Education'
  | 'Business'
  | 'Health & Fitness'
  | 'Family'
  | 'Financial'
  | 'Travel'
  | 'Other';

export type GoalPriority = 'low' | 'medium' | 'high' | 'urgent';
export type GoalStatus = 'active' | 'paused' | 'completed' | 'archived';
export type GoalProgressMode = 'auto' | 'manual';
export type MilestoneStatus = 'pending' | 'in_progress' | 'completed';
export type GoalLinkEntityType = 'task' | 'reminder' | 'savings_goal';

export const GOAL_CATEGORIES: GoalCategory[] = [
  'Personal',
  'Career',
  'Education',
  'Business',
  'Health & Fitness',
  'Family',
  'Financial',
  'Travel',
  'Other',
];

export const GOAL_PRIORITIES: GoalPriority[] = ['low', 'medium', 'high', 'urgent'];
export const GOAL_STATUSES: GoalStatus[] = ['active', 'paused', 'completed', 'archived'];

export interface GoalMilestone {
  id: string;
  goal_id: string;
  user_id: string;
  title: string;
  description: string;
  due_date: string | null;
  status: MilestoneStatus;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GoalLink {
  id: string;
  goal_id: string;
  user_id: string;
  entity_type: GoalLinkEntityType;
  entity_id: string;
  entity_title?: string;
  entity_status?: string;
  created_at: string;
}

export interface UserGoal {
  id: string;
  user_id: string;
  title: string;
  description: string;
  category: GoalCategory;
  priority: GoalPriority;
  status: GoalStatus;
  progress_mode: GoalProgressMode;
  progress_percent: number;
  start_date: string | null;
  target_date: string | null;
  linked_savings_goal_id: string | null;
  completed_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  milestones: GoalMilestone[];
  links: GoalLink[];
  is_overdue: boolean;
}

export interface UpcomingMilestone extends GoalMilestone {
  goal_title: string;
  goal_category: GoalCategory;
}

export interface GoalsSummary {
  total: number;
  active: number;
  paused: number;
  completed: number;
  archived: number;
  overdue: number;
  averageProgress: number;
  upcomingMilestones: UpcomingMilestone[];
}

export interface GoalsListResponse {
  goals: UserGoal[];
  summary: GoalsSummary;
}

export interface GoalLinkOptions {
  tasks: Array<{ id: string; title: string; status: string }>;
  reminders: Array<{ id: string; title: string; status: string }>;
  savingsGoals: Array<{ id: string; name: string; status: string }>;
}

export type ActivityModule =
  | 'assistant'
  | 'memory'
  | 'tasks'
  | 'calendar'
  | 'reminders'
  | 'notifications'
  | 'finance'
  | 'savings_goals'
  | 'music'
  | 'browser'
  | 'goals';

export const ACTIVITY_MODULES: ActivityModule[] = [
  'assistant',
  'memory',
  'tasks',
  'calendar',
  'reminders',
  'notifications',
  'finance',
  'savings_goals',
  'music',
  'browser',
  'goals',
];

export const RETENTION_DAY_OPTIONS = [7, 30, 90, 180, 365] as const;

export interface ActivityPreferences {
  user_id: string;
  logging_enabled: boolean;
  retention_days: number;
  excluded_modules: ActivityModule[];
  created_at: string;
  updated_at: string;
}

export interface ActivityLog {
  id: string;
  user_id: string;
  module: ActivityModule;
  event_type: string;
  description: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ActivitySummary {
  windowDays: number;
  totalEvents: number;
  byModule: Array<{ module: string; count: number }>;
  byEventType: Array<{ event_type: string; count: number }>;
  recentHighlights: ActivityLog[];
}

export interface ActivityListResponse {
  items: ActivityLog[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: ActivitySummary;
  preferences: ActivityPreferences;
}
