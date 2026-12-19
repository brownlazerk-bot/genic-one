import { z } from 'zod';

export const GOAL_CATEGORIES = [
  'Personal',
  'Career',
  'Education',
  'Business',
  'Health & Fitness',
  'Family',
  'Financial',
  'Travel',
  'Other',
] as const;

export const GOAL_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export const GOAL_STATUSES = ['active', 'paused', 'completed', 'archived'] as const;
export const GOAL_PROGRESS_MODES = ['auto', 'manual'] as const;
export const MILESTONE_STATUSES = ['pending', 'in_progress', 'completed'] as const;
export const GOAL_LINK_ENTITY_TYPES = ['task', 'reminder', 'savings_goal'] as const;

export const ACTIVITY_MODULES = [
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
] as const;

export const RETENTION_DAY_OPTIONS = [7, 30, 90, 180, 365] as const;

const ymdDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.');

export const uuidParamSchema = z.string().uuid();

export const createGoalSchema = z
  .object({
    title: z.string().trim().min(1, 'Goal title is required.').max(160),
    description: z.string().trim().max(2000).optional().default(''),
    category: z.enum(GOAL_CATEGORIES).optional().default('Personal'),
    priority: z.enum(GOAL_PRIORITIES).optional().default('medium'),
    progress_mode: z.enum(GOAL_PROGRESS_MODES).optional().default('auto'),
    progress_percent: z.number().int().min(0).max(100).optional().default(0),
    start_date: ymdDateSchema.nullable().optional().default(null),
    target_date: ymdDateSchema.nullable().optional().default(null),
    linked_savings_goal_id: z.string().uuid().nullable().optional().default(null),
  })
  .refine(
    (v) => !v.start_date || !v.target_date || v.target_date >= v.start_date,
    { message: 'Target date must be on or after the start date.', path: ['target_date'] }
  );

export const updateGoalSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(2000).optional(),
    category: z.enum(GOAL_CATEGORIES).optional(),
    priority: z.enum(GOAL_PRIORITIES).optional(),
    status: z.enum(GOAL_STATUSES).optional(),
    progress_mode: z.enum(GOAL_PROGRESS_MODES).optional(),
    progress_percent: z.number().int().min(0).max(100).optional(),
    start_date: ymdDateSchema.nullable().optional(),
    target_date: ymdDateSchema.nullable().optional(),
    linked_savings_goal_id: z.string().uuid().nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'At least one goal field must be provided.',
  });

export const createMilestoneSchema = z.object({
  title: z.string().trim().min(1, 'Milestone title is required.').max(160),
  description: z.string().trim().max(1000).optional().default(''),
  due_date: ymdDateSchema.nullable().optional().default(null),
  status: z.enum(MILESTONE_STATUSES).optional().default('pending'),
  sort_order: z.number().int().min(0).max(1000).optional().default(0),
});

export const updateMilestoneSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    description: z.string().trim().max(1000).optional(),
    due_date: ymdDateSchema.nullable().optional(),
    status: z.enum(MILESTONE_STATUSES).optional(),
    sort_order: z.number().int().min(0).max(1000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'At least one milestone field must be provided.',
  });

export const createGoalLinkSchema = z.object({
  entity_type: z.enum(GOAL_LINK_ENTITY_TYPES),
  entity_id: z.string().uuid(),
});

export const listActivityQuerySchema = z.object({
  module: z.enum(ACTIVITY_MODULES).optional(),
  event_type: z.string().trim().min(1).max(80).optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
});

export const updateActivityPreferencesSchema = z
  .object({
    logging_enabled: z.boolean().optional(),
    retention_days: z
      .number()
      .int()
      .refine((v) => (RETENTION_DAY_OPTIONS as readonly number[]).includes(v), {
        message: 'Retention days must be 7, 30, 90, 180, or 365.',
      })
      .optional(),
    excluded_modules: z.array(z.enum(ACTIVITY_MODULES)).max(11).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: 'At least one activity preference field is required.',
  });

export const purgeActivitySchema = z.object({
  mode: z.enum(['expired', 'older_than_days', 'all']).default('expired'),
  days: z.number().int().min(1).max(3650).optional(),
});
