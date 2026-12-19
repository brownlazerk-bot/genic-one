import { z } from 'zod';

function isSafeAvatarReference(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('avatars/')) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const privacyPreferencesSchema = z
  .object({
    allow_memory_personalization: z.boolean(),
    activity_history_enabled: z.boolean(),
    analytics_opt_in: z.boolean(),
  })
  .strict();

export const notificationPreferencesSchema = z
  .object({
    email_digest: z.boolean(),
    security_alerts: z.boolean(),
    product_updates: z.boolean(),
    task_reminders: z.boolean().optional(),
    event_reminders: z.boolean().optional(),
    reminder_notifications: z.boolean().optional(),
    finance_alerts: z.boolean().optional(),
  })
  .strict();

export const personalizationPreferencesSchema = z
  .object({
    response_language: z.enum(['en', 'rw', 'fr', 'sw']),
    response_style: z.enum(['concise', 'balanced', 'detailed', 'structured']),
    response_length: z.enum(['short', 'medium', 'comprehensive']),
    interests: z.array(z.string().trim().min(1).max(60)).max(15),
    additional_preferences: z.string().trim().max(500),
  })
  .strict();

export const profileUpdateSchema = z
  .object({
    display_name: z.string().trim().min(1, 'Display name is required.').max(80).optional(),
    avatar_url: z
      .string()
      .trim()
      .max(500)
      .refine(isSafeAvatarReference, 'Invalid avatar URL.')
      .nullable()
      .optional(),
    language: z.enum(['en', 'rw', 'fr', 'sw']).optional(),
    theme: z.enum(['light', 'dark', 'system']).optional(),
    timezone: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .regex(/^[A-Za-z0-9_/+.-]+$/, 'Invalid timezone identifier.')
      .optional(),
    onboarding_completed: z.boolean().optional(),
    privacy_preferences: privacyPreferencesSchema.partial().optional(),
    notification_preferences: notificationPreferencesSchema.partial().optional(),
    personalization_preferences: personalizationPreferencesSchema.partial().optional(),
  })
  .strict();

export const avatarUploadRequestSchema = z
  .object({
    contentType: z.enum(['image/png', 'image/jpeg', 'image/webp']),
    fileSize: z.number().int().positive().max(2 * 1024 * 1024),
  })
  .strict();
