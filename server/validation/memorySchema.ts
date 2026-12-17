import { z } from 'zod';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const memoryIdParamSchema = z
  .string()
  .trim()
  .regex(UUID_REGEX, 'Invalid memory identifier.');

export const createMemorySchema = z
  .object({
    title: z.string().trim().min(1, 'Memory title is required.').max(120),
    content: z.string().trim().min(1, 'Memory content is required.').max(2000),
    category: z.string().trim().min(1, 'Category is required.').max(80),
    source: z
      .enum(['manual', 'onboarding', 'settings', 'assistant_confirmed'])
      .default('manual'),
    importance: z.enum(['low', 'medium', 'high']).default('medium'),
    is_active: z.boolean().default(true),
    confirmed: z.boolean().optional(),
  })
  .strict();

export const updateMemorySchema = z
  .object({
    title: z.string().trim().min(1, 'Memory title is required.').max(120).optional(),
    content: z.string().trim().min(1, 'Memory content is required.').max(2000).optional(),
    category: z.string().trim().min(1, 'Category is required.').max(80).optional(),
    importance: z.enum(['low', 'medium', 'high']).optional(),
    is_active: z.boolean().optional(),
  })
  .strict();

export const memoryPreferencesUpdateSchema = z
  .object({
    memory_enabled: z.boolean().optional(),
    auto_save_enabled: z.boolean().optional(),
    require_confirmation: z.boolean().optional(),
  })
  .strict();

export const relevantMemoriesQuerySchema = z
  .object({
    query: z.string().trim().min(1).max(500),
    limit: z.number().int().min(1).max(20).default(5),
    categories: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  })
  .strict();
