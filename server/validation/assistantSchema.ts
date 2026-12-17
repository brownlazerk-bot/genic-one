import { z } from 'zod';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const conversationIdParamSchema = z
  .string()
  .trim()
  .regex(UUID_REGEX, 'Invalid conversation identifier.');

export const createConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
  })
  .strict();

export const renameConversationSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Conversation title cannot be empty.')
      .max(160, 'Conversation title must be 160 characters or fewer.'),
  })
  .strict();

export const sendMessageSchema = z
  .object({
    content: z
      .string()
      .trim()
      .min(1, 'Message cannot be empty.')
      .max(8000, 'Message must be 8,000 characters or fewer.'),
    retryMessageId: z
      .string()
      .trim()
      .regex(UUID_REGEX, 'Invalid retry message identifier.')
      .optional(),
    stream: z.boolean().default(true),
  })
  .strict();
