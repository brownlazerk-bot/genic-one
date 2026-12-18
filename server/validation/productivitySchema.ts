import { z } from 'zod';

export const uuidParamSchema = z.string().uuid('Invalid identifier.');

const isoDateTimeSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), 'Invalid date/time timestamp.');

const timezoneSchema = z
  .string()
  .trim()
  .min(2)
  .max(64)
  .regex(/^[A-Za-z0-9_/+.-]+$/, 'Invalid timezone identifier.');

export const taskPrioritySchema = z.enum(['low', 'medium', 'high', 'urgent']);
export const taskStatusSchema = z.enum(['pending', 'completed', 'archived']);
export const recurrenceRuleSchema = z.enum(['none', 'daily', 'weekly', 'monthly']);

export const createTaskSchema = z
  .object({
    title: z.string().trim().min(1, 'Task title is required.').max(200),
    description: z.string().trim().max(4000).optional().default(''),
    priority: taskPrioritySchema.optional().default('medium'),
    category: z.string().trim().min(1).max(60).optional().default('General'),
    due_at: isoDateTimeSchema.nullable().optional().default(null),
    due_has_time: z.boolean().optional().default(false),
    recurrence_rule: recurrenceRuleSchema.optional().default('none'),
    recurrence_interval: z.number().int().min(1).max(365).optional().default(1),
    reminder_minutes_before: z.number().int().min(0).max(10080).nullable().optional().default(null),
  })
  .strict();

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(4000).optional(),
    status: taskStatusSchema.optional(),
    priority: taskPrioritySchema.optional(),
    category: z.string().trim().min(1).max(60).optional(),
    due_at: isoDateTimeSchema.nullable().optional(),
    due_has_time: z.boolean().optional(),
    recurrence_rule: recurrenceRuleSchema.optional(),
    recurrence_interval: z.number().int().min(1).max(365).optional(),
  })
  .strict();

export const createCalendarEventSchema = z
  .object({
    title: z.string().trim().min(1, 'Event title is required.').max(200),
    description: z.string().trim().max(4000).optional().default(''),
    location: z.string().trim().max(240).optional().default(''),
    start_at: isoDateTimeSchema,
    end_at: isoDateTimeSchema,
    all_day: z.boolean().optional().default(false),
    timezone: timezoneSchema.optional().default('Africa/Kigali'),
    recurrence_rule: recurrenceRuleSchema.optional().default('none'),
    recurrence_until: isoDateTimeSchema.nullable().optional().default(null),
    linked_task_id: z.string().uuid().nullable().optional().default(null),
    reminder_minutes_before: z.number().int().min(0).max(10080).nullable().optional().default(null),
  })
  .strict()
  .refine((val) => Date.parse(val.end_at) >= Date.parse(val.start_at), {
    message: 'End time must be after or equal to start time.',
    path: ['end_at'],
  });

export const updateCalendarEventSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(4000).optional(),
    location: z.string().trim().max(240).optional(),
    start_at: isoDateTimeSchema.optional(),
    end_at: isoDateTimeSchema.optional(),
    all_day: z.boolean().optional(),
    timezone: timezoneSchema.optional(),
    recurrence_rule: recurrenceRuleSchema.optional(),
    recurrence_until: isoDateTimeSchema.nullable().optional(),
    linked_task_id: z.string().uuid().nullable().optional(),
    reminder_minutes_before: z.number().int().min(0).max(10080).nullable().optional(),
  })
  .strict();

export const createReminderSchema = z
  .object({
    title: z.string().trim().min(1, 'Reminder title is required.').max(200),
    notes: z.string().trim().max(2000).optional().default(''),
    remind_at: isoDateTimeSchema,
    timezone: timezoneSchema.optional().default('Africa/Kigali'),
    repeat_interval: recurrenceRuleSchema.optional().default('none'),
    task_id: z.string().uuid().nullable().optional().default(null),
    event_id: z.string().uuid().nullable().optional().default(null),
    offset_minutes_before: z.number().int().min(0).max(10080).nullable().optional().default(null),
  })
  .strict();

export const updateReminderSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    notes: z.string().trim().max(2000).optional(),
    remind_at: isoDateTimeSchema.optional(),
    timezone: timezoneSchema.optional(),
    repeat_interval: recurrenceRuleSchema.optional(),
    status: z.enum(['pending', 'snoozed', 'delivered', 'completed']).optional(),
    task_id: z.string().uuid().nullable().optional(),
    event_id: z.string().uuid().nullable().optional(),
    offset_minutes_before: z.number().int().min(0).max(10080).nullable().optional(),
  })
  .strict();

export const snoozeReminderSchema = z
  .object({
    minutes: z.number().int().min(1).max(10080).optional(),
    until: isoDateTimeSchema.optional(),
  })
  .strict()
  .refine((val) => val.minutes !== undefined || val.until !== undefined, {
    message: 'Provide either snooze minutes or a target timestamp.',
  });

export const markNotificationReadSchema = z
  .object({
    is_read: z.boolean().optional().default(true),
  })
  .strict();
