import { Router, type Response } from 'express';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  buildSystemInstruction,
  evaluateMemoryCandidateForTurn,
  generateAssistantResponse,
  generateAssistantStream,
  mapGeminiError,
  type ConversationTurnRecord,
  type PersonalizationContext,
} from '../services/geminiAssistant.ts';
import {
  retrieveRelevantMemoriesForUser,
  type StoredMemoryRecord,
} from '../services/memoryRetrieval.ts';
import {
  executeFinanceToolCall,
  FINANCE_TOOL_NAMES,
} from '../services/assistantFinanceTools.ts';
import {
  BROWSER_TOOL_NAMES,
  executeBrowserToolCall,
} from '../services/assistantBrowserTools.ts';
import {
  executeGoalsActivityToolCall,
  GOALS_ACTIVITY_TOOL_NAMES,
} from '../services/assistantGoalsActivityTools.ts';
import {
  executeMusicToolCall,
  MUSIC_TOOL_NAMES,
} from '../services/assistantMusicTools.ts';
import { recordActivityEvent } from '../services/activityService.ts';
import { executeProductivityToolCall } from '../services/assistantProductivityTools.ts';
import { getSafeTimezone } from '../services/productivityService.ts';
import {
  conversationIdParamSchema,
  createConversationSchema,
  renameConversationSchema,
  sendMessageSchema,
} from '../validation/assistantSchema.ts';

const router = Router();

router.use(requireAuth);

function isMissingTableError(error: { code?: string } | null): boolean {
  return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01'));
}

function buildConversationTitleFromPrompt(prompt: string): string {
  const normalized = prompt.replace(/\s+/g, ' ').trim();
  if (!normalized) return 'New conversation';
  if (normalized.length <= 56) return normalized;
  return `${normalized.slice(0, 53).trimEnd()}...`;
}

function writeSseEvent(res: Response, event: string, data: unknown): void {
  if (res.writableEnded) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

router.get('/conversations', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data, error } = await userClient
      .from('ai_conversations')
      .select('*')
      .eq('user_id', user.id)
      .order('last_message_at', { ascending: false })
      .limit(100);

    if (error) {
      if (isMissingTableError(error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table ai_conversations has not been created yet. Apply supabase/migrations/003_create_ai_conversations.sql.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to load conversations.' });
      return;
    }

    res.json({ conversations: data || [] });
  } catch {
    res.status(500).json({ error: 'Unexpected error loading conversations.' });
  }
});

router.post('/conversations', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  const parsed = createConversationSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid conversation payload.',
    });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data, error } = await userClient
      .from('ai_conversations')
      .insert({
        user_id: user.id,
        title: parsed.data.title || 'New conversation',
      })
      .select('*')
      .single();

    if (error || !data) {
      if (isMissingTableError(error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table ai_conversations has not been created yet. Apply supabase/migrations/003_create_ai_conversations.sql.',
        });
        return;
      }
      res.status(400).json({ error: 'Unable to create conversation.' });
      return;
    }

    res.status(201).json({ conversation: data });
  } catch {
    res.status(500).json({ error: 'Unexpected error creating conversation.' });
  }
});

router.get('/conversations/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  const idParsed = conversationIdParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid conversation identifier.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: conversation, error: convError } = await userClient
      .from('ai_conversations')
      .select('*')
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .maybeSingle();

    if (convError) {
      if (isMissingTableError(convError)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database conversation tables are not created yet. Apply supabase/migrations/003_create_ai_conversations.sql.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to load conversation.' });
      return;
    }

    if (!conversation) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const { data: messages, error: msgError } = await userClient
      .from('ai_messages')
      .select('*')
      .eq('conversation_id', conversation.id)
      .eq('user_id', user.id)
      .order('created_at', { ascending: true });

    if (msgError) {
      if (isMissingTableError(msgError)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table ai_messages has not been created yet. Apply supabase/migrations/003_create_ai_conversations.sql.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to load conversation messages.' });
      return;
    }

    res.json({
      conversation,
      messages: messages || [],
    });
  } catch {
    res.status(500).json({ error: 'Unexpected error loading conversation.' });
  }
});

router.patch('/conversations/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  const idParsed = conversationIdParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid conversation identifier.' });
    return;
  }

  const parsed = renameConversationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid conversation title.',
    });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: updated, error } = await userClient
      .from('ai_conversations')
      .update({ title: parsed.data.title })
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table ai_conversations has not been created yet. Apply supabase/migrations/003_create_ai_conversations.sql.',
        });
        return;
      }
      res.status(400).json({ error: 'Unable to rename conversation.' });
      return;
    }

    if (!updated) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    res.json({ conversation: updated });
  } catch {
    res.status(500).json({ error: 'Unexpected error renaming conversation.' });
  }
});

router.delete('/conversations/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const accessToken = req.accessToken!;

  const idParsed = conversationIdParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid conversation identifier.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(accessToken);
    const { data: deleted, error } = await userClient
      .from('ai_conversations')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) {
        res.status(503).json({
          code: 'MIGRATION_REQUIRED',
          error:
            'Database table ai_conversations has not been created yet. Apply supabase/migrations/003_create_ai_conversations.sql.',
        });
        return;
      }
      res.status(400).json({ error: 'Unable to delete conversation.' });
      return;
    }

    if (!deleted) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    res.json({ deletedId: deleted.id });
  } catch {
    res.status(500).json({ error: 'Unexpected error deleting conversation.' });
  }
});

router.post(
  '/conversations/:id/messages',
  async (req: AuthenticatedRequest, res: Response) => {
    const user = req.authUser!;
    const accessToken = req.accessToken!;

    const idParsed = conversationIdParamSchema.safeParse(req.params.id);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }

    const parsed = sendMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid message payload.',
      });
      return;
    }

    const userClient = createUserSupabaseClient(accessToken);

    try {
      const promptTextInitial = parsed.data.content;
      const isRetry = Boolean(parsed.data.retryMessageId);

      // 1. Parallelize independent Supabase queries to minimize pre-stream latency
      const messagesQuery = isRetry
        ? userClient
            .from('ai_messages')
            .select('id, role, content, created_at')
            .eq('conversation_id', idParsed.data)
            .eq('user_id', user.id)
            .order('created_at', { ascending: true })
        : userClient
            .from('ai_messages')
            .select('id, role, content, created_at')
            .eq('conversation_id', idParsed.data)
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(20);

      const [convRes, msgsRes, profileRes, prefsRes, retrievalRes] = await Promise.all([
        userClient
          .from('ai_conversations')
          .select('*')
          .eq('id', idParsed.data)
          .eq('user_id', user.id)
          .maybeSingle(),
        messagesQuery,
        userClient
          .from('user_profiles')
          .select('display_name, language, timezone, personalization_preferences')
          .eq('id', user.id)
          .maybeSingle(),
        userClient
          .from('memory_preferences')
          .select('memory_enabled, auto_save_enabled, require_confirmation')
          .eq('user_id', user.id)
          .maybeSingle(),
        retrieveRelevantMemoriesForUser(userClient, user.id, {
          query: promptTextInitial,
          limit: 6,
        }).catch(() => ({ memoryEnabled: true, matches: [] })),
      ]);

      const { data: conversation, error: convErr } = convRes;
      if (convErr) {
        if (isMissingTableError(convErr)) {
          res.status(503).json({
            code: 'MIGRATION_REQUIRED',
            error:
              'Database conversation tables are not created yet. Apply supabase/migrations/003_create_ai_conversations.sql.',
          });
          return;
        }
        res.status(500).json({ error: 'Unable to verify conversation.' });
        return;
      }

      if (!conversation) {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }

      const { data: existingMsgs, error: msgsErr } = msgsRes;
      if (msgsErr) {
        if (isMissingTableError(msgsErr)) {
          res.status(503).json({
            code: 'MIGRATION_REQUIRED',
            error:
              'Database table ai_messages has not been created yet. Apply supabase/migrations/003_create_ai_conversations.sql.',
          });
          return;
        }
        res.status(500).json({ error: 'Unable to load conversation context.' });
        return;
      }

      const rawHistory = (existingMsgs || []) as ConversationTurnRecord[];
      const historyList = isRetry ? rawHistory : [...rawHistory].reverse();

      let savedUserMessage: Record<string, unknown> | null = null;
      let priorContextMessages: ConversationTurnRecord[] = historyList;
      let promptText = promptTextInitial;

      if (parsed.data.retryMessageId) {
        const retryIndex = historyList.findIndex(
          (m) => m.id === parsed.data.retryMessageId && m.role === 'user'
        );
        if (retryIndex === -1) {
          res.status(404).json({
            error: 'Original message to retry was not found in this conversation.',
          });
          return;
        }

        const { data: fullRetryRow } = await userClient
          .from('ai_messages')
          .select('*')
          .eq('id', parsed.data.retryMessageId)
          .eq('conversation_id', conversation.id)
          .eq('user_id', user.id)
          .single();

        savedUserMessage = fullRetryRow;
        promptText = historyList[retryIndex].content;
        priorContextMessages = historyList.slice(0, retryIndex);
      } else {
        // Persist user message before calling Gemini so history is preserved even on provider failure
        const { data: insertedUserMsg, error: insertMsgErr } = await userClient
          .from('ai_messages')
          .insert({
            conversation_id: conversation.id,
            user_id: user.id,
            role: 'user',
            content: promptText,
            metadata: {},
          })
          .select('*')
          .single();

        if (insertMsgErr || !insertedUserMsg) {
          res.status(400).json({ error: 'Unable to store your message.' });
          return;
        }
        savedUserMessage = insertedUserMsg;
      }

      // Auto-title conversation on first turn in parallel/non-blocking style if still default
      let nextConversationTitle: string = conversation.title;
      if (historyList.length === 0 && conversation.title === 'New conversation') {
        const autoTitle = buildConversationTitleFromPrompt(promptText);
        if (autoTitle !== conversation.title) {
          const { data: renamed } = await userClient
            .from('ai_conversations')
            .update({ title: autoTitle })
            .eq('id', conversation.id)
            .eq('user_id', user.id)
            .select('title')
            .maybeSingle();
          if (renamed?.title) {
            nextConversationTitle = renamed.title;
          }
        }
      }

      const profileRow = profileRes.data;
      const persObj = (profileRow?.personalization_preferences ||
        {}) as Record<string, unknown>;

      const supportedLangs = ['en', 'rw', 'fr', 'sw'] as const;
      const rawLang =
        typeof persObj.response_language === 'string'
          ? persObj.response_language
          : profileRow?.language;
      const responseLanguage = supportedLangs.includes(
        rawLang as (typeof supportedLangs)[number]
      )
        ? (rawLang as PersonalizationContext['responseLanguage'])
        : 'en';

      const supportedStyles = [
        'concise',
        'balanced',
        'detailed',
        'structured',
      ] as const;
      const responseStyle = supportedStyles.includes(
        persObj.response_style as (typeof supportedStyles)[number]
      )
        ? (persObj.response_style as PersonalizationContext['responseStyle'])
        : 'balanced';

      const supportedLengths = ['short', 'medium', 'comprehensive'] as const;
      const responseLength = supportedLengths.includes(
        persObj.response_length as (typeof supportedLengths)[number]
      )
        ? (persObj.response_length as PersonalizationContext['responseLength'])
        : 'medium';

      const userTimezone = getSafeTimezone(
        typeof profileRow?.timezone === 'string' ? profileRow.timezone : null
      );

      const personalization: PersonalizationContext = {
        displayName:
          (typeof profileRow?.display_name === 'string' &&
            profileRow.display_name.trim()) ||
          user.displayNameMeta ||
          'User',
        timezone: userTimezone,
        responseLanguage,
        responseStyle,
        responseLength,
        interests: Array.isArray(persObj.interests)
          ? persObj.interests.filter((x): x is string => typeof x === 'string')
          : [],
        additionalPreferences:
          typeof persObj.additional_preferences === 'string'
            ? persObj.additional_preferences
            : '',
      };

      const memoryPrefs = prefsRes.data;
      const memoryEnabled = memoryPrefs ? memoryPrefs.memory_enabled !== false : true;
      const autoSaveEnabled = memoryPrefs
        ? memoryPrefs.auto_save_enabled === true
        : false;
      const requireConfirmation = memoryPrefs
        ? memoryPrefs.require_confirmation !== false
        : true;

      let relevantMemories: StoredMemoryRecord[] = [];
      if (memoryEnabled) {
        if (isRetry && promptText !== promptTextInitial) {
          const retryRetrieval = await retrieveRelevantMemoriesForUser(
            userClient,
            user.id,
            { query: promptText, limit: 6 }
          );
          if (retryRetrieval.memoryEnabled) {
            relevantMemories = retryRetrieval.matches.map((m) => m.memory);
          }
        } else if (retrievalRes.memoryEnabled) {
          relevantMemories = retrievalRes.matches.map((m) => m.memory);
        }
      }

      const systemInstruction = buildSystemInstruction(
        personalization,
        relevantMemories,
        memoryEnabled,
        { autoSaveEnabled, requireConfirmation }
      );

      const executeTool = (name: string, args: Record<string, unknown>) =>
        FINANCE_TOOL_NAMES.has(name)
          ? executeFinanceToolCall({
              name,
              args,
              userClient,
              userId: user.id,
              timezone: userTimezone,
            })
          : MUSIC_TOOL_NAMES.has(name)
            ? executeMusicToolCall({
                name,
                args,
                userClient,
                userId: user.id,
              })
            : BROWSER_TOOL_NAMES.has(name)
              ? executeBrowserToolCall({
                  name,
                  args,
                  userClient,
                  userId: user.id,
                })
              : GOALS_ACTIVITY_TOOL_NAMES.has(name)
                ? executeGoalsActivityToolCall({
                    name,
                    args,
                    userClient,
                    userId: user.id,
                  })
                : executeProductivityToolCall({
                    name,
                    args,
                    userClient,
                    userId: user.id,
                    timezone: userTimezone,
                  });

      const useStream = parsed.data.stream !== false;

      if (!useStream) {
        try {
          const { text, model, productivityActions } = await generateAssistantResponse({
            systemInstruction,
            priorMessages: priorContextMessages,
            userMessage: promptText,
            executeTool,
          });

          const { suggestion, autoSavedMemory } =
            await evaluateMemoryCandidateForTurn({
              userClient,
              userId: user.id,
              userMessage: promptText,
              memoryEnabled,
              autoSaveEnabled,
              requireConfirmation,
              existingMemories: relevantMemories,
              executedProductivityTools: productivityActions.length > 0,
            });

          const metadataPayload: Record<string, unknown> = {
            model,
            used_memory_count: relevantMemories.length,
          };
          if (productivityActions.length > 0) {
            metadataPayload.productivity_actions = productivityActions;
          }
          if (suggestion) metadataPayload.memory_suggestion = suggestion;
          if (autoSavedMemory) {
            metadataPayload.auto_saved_memory = {
              id: autoSavedMemory.id,
              title: autoSavedMemory.title,
              category: autoSavedMemory.category,
            };
          }

          const { data: assistantMessage, error: saveAssistantErr } =
            await userClient
              .from('ai_messages')
              .insert({
                conversation_id: conversation.id,
                user_id: user.id,
                role: 'assistant',
                content: text,
                metadata: metadataPayload,
              })
              .select('*')
              .single();

          if (saveAssistantErr || !assistantMessage) {
            res.status(500).json({
              error: 'Generated response could not be persisted.',
              userMessage: savedUserMessage,
            });
            return;
          }

          await recordActivityEvent({
            userClient,
            userId: user.id,
            module: 'assistant',
            eventType: 'ai_turn_completed',
            description: `Completed an AI conversation turn (${productivityActions.length} tool action(s)).`,
            metadata: {
              conversation_id: conversation.id,
              tools_used_count: productivityActions.length,
            },
          });

          res.json({
            userMessage: savedUserMessage,
            assistantMessage,
            conversationTitle: nextConversationTitle,
            memorySuggestion: suggestion,
            autoSavedMemory,
            productivityActions,
          });
          return;
        } catch (err) {
          console.error('[assistantRoute] Non-stream assistant failure:', err);
          const mapped = mapGeminiError(err);
          res.status(mapped.status).json({
            code: mapped.code,
            error: mapped.message,
            userMessage: savedUserMessage,
            conversationTitle: nextConversationTitle,
          });
          return;
        }
      }

      // 5. Streaming SSE path
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const abortController = new AbortController();
      res.on('close', () => {
        if (!res.writableEnded) {
          abortController.abort();
        }
      });

      writeSseEvent(res, 'start', {
        userMessage: savedUserMessage,
        conversationTitle: nextConversationTitle,
        usedMemoryCount: relevantMemories.length,
      });

      try {
        const { text, model, productivityActions } = await generateAssistantStream({
          systemInstruction,
          priorMessages: priorContextMessages,
          userMessage: promptText,
          onDelta: (chunk) => {
            writeSseEvent(res, 'delta', { text: chunk });
          },
          onToolActivity: (action) => {
            writeSseEvent(res, 'tool', { action });
          },
          executeTool,
          signal: abortController.signal,
        });

        if (abortController.signal.aborted) {
          res.end();
          return;
        }

        const { suggestion, autoSavedMemory } =
          await evaluateMemoryCandidateForTurn({
            userClient,
            userId: user.id,
            userMessage: promptText,
            memoryEnabled,
            autoSaveEnabled,
            requireConfirmation,
            existingMemories: relevantMemories,
            executedProductivityTools: productivityActions.length > 0,
          });

        const metadataPayload: Record<string, unknown> = {
          model,
          used_memory_count: relevantMemories.length,
        };
        if (productivityActions.length > 0) {
          metadataPayload.productivity_actions = productivityActions;
        }
        if (suggestion) metadataPayload.memory_suggestion = suggestion;
        if (autoSavedMemory) {
          metadataPayload.auto_saved_memory = {
            id: autoSavedMemory.id,
            title: autoSavedMemory.title,
            category: autoSavedMemory.category,
          };
        }

        const { data: assistantMessage, error: saveAssistantErr } =
          await userClient
            .from('ai_messages')
            .insert({
              conversation_id: conversation.id,
              user_id: user.id,
              role: 'assistant',
              content: text,
              metadata: metadataPayload,
            })
            .select('*')
            .single();

        if (saveAssistantErr || !assistantMessage) {
          writeSseEvent(res, 'error', {
            code: 'MESSAGE_SAVE_FAILED',
            error: 'Assistant response could not be saved to your conversation.',
            userMessage: savedUserMessage,
          });
          res.end();
          return;
        }

        await recordActivityEvent({
          userClient,
          userId: user.id,
          module: 'assistant',
          eventType: 'ai_turn_completed',
          description: `Completed a streaming AI turn (${productivityActions.length} tool action(s)).`,
          metadata: {
            conversation_id: conversation.id,
            tools_used_count: productivityActions.length,
          },
        });

        writeSseEvent(res, 'done', {
          userMessage: savedUserMessage,
          assistantMessage,
          conversationTitle: nextConversationTitle,
          memorySuggestion: suggestion,
          autoSavedMemory,
          productivityActions,
        });
        res.end();
      } catch (err) {
        console.error('[assistantRoute] Stream assistant failure:', err);
        const mapped = mapGeminiError(err);
        writeSseEvent(res, 'error', {
          code: mapped.code,
          error: mapped.message,
          userMessage: savedUserMessage,
          conversationTitle: nextConversationTitle,
        });
        res.end();
      }
    } catch (outerErr) {
      console.error('[assistantRoute] Unexpected route failure:', outerErr);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Unexpected error generating assistant response.' });
      } else {
        writeSseEvent(res, 'error', {
          code: 'INTERNAL_ERROR',
          error: 'Unexpected error generating assistant response.',
        });
        res.end();
      }
    }
  }
);

export default router;
