import { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getServerConfig } from '../config/env.ts';
import type { StoredMemoryRecord } from './memoryRetrieval.ts';

import { getUserDayBounds, getSafeTimezone } from './productivityService.ts';
import {
  PRODUCTIVITY_TOOL_DECLARATIONS,
  type ProductivityToolActionRecord,
} from './assistantProductivityTools.ts';

export interface PersonalizationContext {
  displayName: string;
  timezone: string;
  responseLanguage: 'en' | 'rw' | 'fr' | 'sw';
  responseStyle: 'concise' | 'balanced' | 'detailed' | 'structured';
  responseLength: 'short' | 'medium' | 'comprehensive';
  interests: string[];
  additionalPreferences: string;
}

export interface ConversationTurnRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
}

export interface MemorySuggestionCandidate {
  title: string;
  content: string;
  category: string;
  importance: 'low' | 'medium' | 'high';
}

export interface GeminiProviderErrorInfo {
  status: number;
  code: string;
  message: string;
}

const LANGUAGE_NAMES: Record<PersonalizationContext['responseLanguage'], string> = {
  en: 'English',
  rw: 'Kinyarwanda',
  fr: 'French',
  sw: 'Swahili',
};

const STYLE_INSTRUCTIONS: Record<PersonalizationContext['responseStyle'], string> = {
  concise: 'Be concise, direct, and avoid unnecessary filler.',
  balanced: 'Provide a clear, balanced, practical response.',
  detailed: 'Give thorough, well-explained reasoning and helpful examples.',
  structured: 'Organize your response cleanly with structured headings or bullet points.',
};

const LENGTH_INSTRUCTIONS: Record<PersonalizationContext['responseLength'], string> = {
  short: 'Keep the reply brief (roughly 1 to 3 short paragraphs or a compact list).',
  medium: 'Aim for a moderate, well-paced answer that covers key details.',
  comprehensive: 'Provide a comprehensive, in-depth answer covering nuances and next steps.',
};

const MAX_HISTORY_TURNS = 16;
const MAX_HISTORY_CHARS = 24000;

const DEFAULT_INTERACTIONS_MODEL = 'gemini-3.5-flash-lite';
const RETIRED_OR_UNAVAILABLE_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-flash-8b',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
]);

const VALID_GEMINI_MODEL_PATTERN = /^(gemini|gemma|learnlm|veo|lyria|genie)-[a-z0-9._-]+$/i;

function resolveUsableGeminiModel(configuredModel: string): string {
  const normalized = configuredModel.trim().replace(/^models\//i, '');
  if (
    !normalized ||
    !VALID_GEMINI_MODEL_PATTERN.test(normalized) ||
    RETIRED_OR_UNAVAILABLE_MODELS.has(normalized.toLowerCase())
  ) {
    return DEFAULT_INTERACTIONS_MODEL;
  }
  return normalized;
}

function isModelNotFoundError(err: unknown): boolean {
  const errObj = err as { status?: number; statusCode?: number; name?: string; message?: string } | null;
  const status =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.statusCode === 'number'
        ? errObj.statusCode
        : 0;
  const msg = typeof errObj?.message === 'string' ? errObj.message.toLowerCase() : '';
  return (
    status === 404 ||
    errObj?.name === 'NotFoundError' ||
    msg.includes('no longer available') ||
    msg.includes('not_found')
  );
}

function createGeminiClient(): { ai: GoogleGenAI; model: string } {
  const { geminiApiKey, geminiModel } = getServerConfig();
  if (!geminiApiKey || geminiApiKey === 'MY_GEMINI_API_KEY') {
    throw {
      status: 503,
      code: 'GEMINI_NOT_CONFIGURED',
      message:
        'Gemini AI is not configured yet. Please set GEMINI_API_KEY in the server Secrets panel.',
    } satisfies GeminiProviderErrorInfo;
  }

  const ai = new GoogleGenAI({
    apiKey: geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  return { ai, model: resolveUsableGeminiModel(geminiModel) };
}

export function mapGeminiError(err: unknown): GeminiProviderErrorInfo {
  if (
    err &&
    typeof err === 'object' &&
    'status' in err &&
    'code' in err &&
    'message' in err &&
    typeof (err as GeminiProviderErrorInfo).status === 'number'
  ) {
    return err as GeminiProviderErrorInfo;
  }

  const errObj = err as {
    status?: number;
    statusCode?: number;
    code?: string | number;
    name?: string;
    message?: string;
  } | null;
  const rawMessage = typeof errObj?.message === 'string' ? errObj.message : '';
  const lower = rawMessage.toLowerCase();
  const status =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.statusCode === 'number'
        ? errObj.statusCode
        : 0;

  if (
    status === 429 ||
    errObj?.name === 'RateLimitError' ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota')
  ) {
    return {
      status: 429,
      code: 'GEMINI_RATE_LIMITED',
      message:
        'The AI service is currently rate-limited or out of quota. Please wait a moment and retry.',
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('api key')
  ) {
    return {
      status: 502,
      code: 'GEMINI_AUTH_FAILED',
      message:
        'Gemini API authentication failed. Please verify GEMINI_API_KEY in your Secrets settings.',
    };
  }

  if (
    status === 404 ||
    errObj?.name === 'NotFoundError' ||
    lower.includes('not_found') ||
    lower.includes('no longer available') ||
    lower.includes('model not found')
  ) {
    return {
      status: 502,
      code: 'GEMINI_MODEL_ERROR',
      message:
        'The configured Gemini model could not be reached. Please check GEMINI_MODEL configuration.',
    };
  }

  if (status === 400 || lower.includes('invalid_argument')) {
    return {
      status: 400,
      code: 'GEMINI_INVALID_REQUEST',
      message: 'The AI request could not be processed. Please adjust your message and try again.',
    };
  }

  if (status === 503 || lower.includes('unavailable') || lower.includes('overloaded')) {
    return {
      status: 503,
      code: 'GEMINI_UNAVAILABLE',
      message: 'Gemini AI is temporarily busy. Please try again in a moment.',
    };
  }

  if (
    lower.includes('fetch') ||
    lower.includes('network') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound')
  ) {
    return {
      status: 502,
      code: 'GEMINI_NETWORK_ERROR',
      message: 'Network error while contacting Gemini AI. Please retry in a moment.',
    };
  }

  return {
    status: 502,
    code: 'GEMINI_PROVIDER_ERROR',
    message: 'Gemini AI encountered an error while generating a response. Please retry.',
  };
}

export function buildSystemInstruction(
  personalization: PersonalizationContext,
  relevantMemories: StoredMemoryRecord[],
  memoryEnabled: boolean,
  consentPolicy: { autoSaveEnabled: boolean; requireConfirmation: boolean }
): string {
  const tz = getSafeTimezone(personalization.timezone);
  const now = new Date();
  const bounds = getUserDayBounds(tz, now);
  let weekdayName = '';
  try {
    weekdayName = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'long',
    }).format(now);
  } catch {
    weekdayName = '';
  }

  const lines: string[] = [
    'You are GENIC, an intelligent, trustworthy personal assistant for everyday life and personal productivity.',
    'Keep responses accurate, helpful, calm, and respectful.',
    'Do not claim to have completed real-world actions or saved records unless the corresponding productivity tool returned saved=true.',
    '',
    'USER CURRENT DATE & TIME:',
    `- Timezone: ${tz}`,
    `- Current local date: ${bounds.localDate}${weekdayName ? ` (${weekdayName})` : ''}`,
    `- Current local time: ${bounds.localTime} (24-hour)`,
    '',
    'LANGUAGE RULES:',
    `- The user's preferred response language is ${LANGUAGE_NAMES[personalization.responseLanguage]}.`,
    '- Understand and respond naturally in English, Kinyarwanda, French, or Swahili.',
    '- Use the user\'s preferred response language by default, EXCEPT when the user writes in or explicitly requests another language in the current message—then respond naturally in that requested language without unnecessary translation.',
    '',
    'PRODUCTIVITY & TOOL USE RULES:',
    '- You have authenticated tools for the user’s private Tasks (`list_tasks`, `create_task`, `update_task`, `complete_task`, `delete_or_archive_task`), Calendar (`list_calendar_events`, `create_calendar_event`, `delete_calendar_event`), Reminders (`list_reminders`, `create_reminder`, `snooze_or_complete_reminder`), and Daily Briefing (`get_daily_briefing`).',
    '- Whenever the user asks what is on their schedule, what tasks are overdue/due today/upcoming, what reminders they have, or what to prioritize today, ALWAYS call the relevant read tool (`get_daily_briefing`, `list_tasks`, `list_calendar_events`, `list_reminders`) instead of guessing or fabricating.',
    '- Never invent or fabricate tasks, calendar events, or reminders that were not returned by a tool.',
    '- For natural-language scheduling or reminders with a clear date and time (for example "tomorrow at 9 AM", "at 6 PM", "every Monday at 8:00 AM"), convert the relative date/time into YYYY-MM-DD and 24-hour HH:MM using the user’s current local date and timezone above and execute `create_reminder`, `create_task`, or `create_calendar_event`.',
    '- If a request to create a reminder or timed calendar event omits a concrete time or date or is genuinely ambiguous, ask a concise clarifying question BEFORE saving rather than guessing silently.',
    '- Before permanently deleting or archiving a task or deleting a calendar event, ask the user for confirmation first unless they already explicitly confirmed deleting that exact item in this conversation.',
    '- Never claim a task, event, or reminder was created, updated, snoozed, completed, archived, or deleted unless the tool output explicitly reported saved=true.',
    '',
    'PERSONALIZATION:',
    `- Preferred display name: ${personalization.displayName || 'User'} (use naturally when appropriate; do not reveal raw account metadata or internal identifiers).`,
    `- Response style: ${STYLE_INSTRUCTIONS[personalization.responseStyle]}`,
    `- Response length: ${LENGTH_INSTRUCTIONS[personalization.responseLength]}`,
  ];

  if (personalization.interests.length > 0) {
    lines.push(`- User interests: ${personalization.interests.slice(0, 12).join(', ')}.`);
  }

  if (personalization.additionalPreferences.trim()) {
    lines.push(
      `- Additional user instructions: ${personalization.additionalPreferences.trim().slice(0, 500)}`
    );
  }

  lines.push('');
  if (memoryEnabled && relevantMemories.length > 0) {
    lines.push('RELEVANT PERSONAL MEMORIES (PRIVATE TO THIS USER — USE ONLY WHEN HELPFUL):');
    for (const mem of relevantMemories) {
      lines.push(
        `- [${mem.category} | ${mem.importance}] ${mem.title}: ${mem.content}`
      );
    }
    lines.push('Use these memories naturally without reciting them robotically.');
  } else if (!memoryEnabled) {
    lines.push(
      'MEMORY STATUS: Personal memory is disabled by the user. Do not claim to remember past saved context beyond this conversation.'
    );
  } else {
    lines.push('MEMORY STATUS: No relevant saved memories matched this query.');
  }

  lines.push('');
  lines.push('MEMORY CONSENT:');
  if (!memoryEnabled) {
    lines.push('- Memory is disabled; never promise to save permanent memories.');
  } else if (consentPolicy.requireConfirmation) {
    lines.push(
      '- Confirmation is required before saving new memories. Never claim a memory was silently saved without user approval.'
    );
  } else if (consentPolicy.autoSaveEnabled) {
    lines.push(
      '- Only durable, non-sensitive preferences/goals may be saved; never store passwords, PINs, IDs, or financial secrets.'
    );
  } else {
    lines.push('- Automatic memory saving is disabled.');
  }

  return lines.join('\n');
}

export function buildBoundedInteractionSteps(
  priorMessages: ConversationTurnRecord[],
  currentUserMessage: string
) {
  const selected: ConversationTurnRecord[] = [];
  let charBudget = MAX_HISTORY_CHARS;

  for (let i = priorMessages.length - 1; i >= 0; i -= 1) {
    if (selected.length >= MAX_HISTORY_TURNS) break;
    const msg = priorMessages[i];
    if (!msg.content.trim()) continue;
    if (msg.content.length > charBudget && selected.length > 0) break;
    charBudget -= msg.content.length;
    selected.unshift(msg);
  }

  const steps: Array<{
    type: 'user_input' | 'model_output';
    content: Array<{ type: 'text'; text: string }>;
  }> = selected.map((msg) => ({
    type: msg.role === 'user' ? 'user_input' : 'model_output',
    content: [{ type: 'text', text: msg.content }],
  }));

  steps.push({
    type: 'user_input',
    content: [{ type: 'text', text: currentUserMessage }],
  });

  return steps;
}

export type ToolExecutor = (
  name: string,
  args: Record<string, unknown>
) => Promise<{ output: Record<string, unknown>; action?: ProductivityToolActionRecord }>;

interface StreamStepAccumulator {
  index: number;
  type: string;
  id?: string;
  name?: string;
  argumentsObj?: Record<string, unknown>;
  argumentsRaw: string;
  signature?: string;
  summary?: Array<Record<string, unknown>>;
  textParts: string[];
  rawStep: Record<string, unknown>;
}

function finalizeStreamedSteps(
  stepMap: Map<number, StreamStepAccumulator>
): Array<Record<string, unknown>> {
  const ordered = Array.from(stepMap.values()).sort((a, b) => a.index - b.index);
  return ordered.map((entry) => {
    if (entry.type === 'thought') {
      const thoughtStep: Record<string, unknown> = { type: 'thought' };
      if (entry.signature) thoughtStep.signature = entry.signature;
      if (entry.summary && entry.summary.length > 0) thoughtStep.summary = entry.summary;
      return thoughtStep;
    }

    if (entry.type === 'function_call') {
      let parsedArgs: Record<string, unknown> = entry.argumentsObj
        ? { ...entry.argumentsObj }
        : {};
      if (entry.argumentsRaw.trim()) {
        try {
          const parsed = JSON.parse(entry.argumentsRaw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            parsedArgs = parsed as Record<string, unknown>;
          }
        } catch {
          // Keep any arguments object already present
        }
      }
      return {
        type: 'function_call',
        id: entry.id || '',
        name: entry.name || '',
        arguments: parsedArgs,
      };
    }

    if (entry.type === 'model_output' && entry.textParts.length > 0) {
      return {
        type: 'model_output',
        content: [{ type: 'text', text: entry.textParts.join('') }],
      };
    }

    return entry.rawStep;
  });
}

export async function generateAssistantStream(params: {
  systemInstruction: string;
  priorMessages: ConversationTurnRecord[];
  userMessage: string;
  onDelta: (chunk: string) => void;
  onToolActivity?: (action: ProductivityToolActionRecord) => void;
  executeTool?: ToolExecutor;
  signal?: AbortSignal;
}): Promise<{ text: string; model: string; productivityActions: ProductivityToolActionRecord[] }> {
  const { ai, model } = createGeminiClient();
  const baseSteps = buildBoundedInteractionSteps(params.priorMessages, params.userMessage);
  type InteractionObj = Exclude<
    Awaited<ReturnType<typeof ai.interactions.get>>,
    AsyncIterable<unknown>
  >;
  type InteractionStep = NonNullable<InteractionObj['steps']>[number];
  const conversationSteps: InteractionStep[] = [...baseSteps];

  const tools = params.executeTool ? PRODUCTIVITY_TOOL_DECLARATIONS : undefined;
  const productivityActions: ProductivityToolActionRecord[] = [];
  const MAX_ROUNDS = 4;
  let activeModel = model;
  let fullText = '';

  try {
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      if (params.signal?.aborted) break;

      const allowToolsThisRound = round < MAX_ROUNDS - 1 ? tools : undefined;
      let stream;
      try {
        stream = await ai.interactions.create({
          model: activeModel,
          input: conversationSteps,
          system_instruction: params.systemInstruction,
          tools: allowToolsThisRound,
          generation_config: {
            thinking_level: 'low',
          },
          stream: true,
          store: false,
        });
      } catch (createErr) {
        if (
          round === 0 &&
          activeModel !== DEFAULT_INTERACTIONS_MODEL &&
          isModelNotFoundError(createErr)
        ) {
          activeModel = DEFAULT_INTERACTIONS_MODEL;
          stream = await ai.interactions.create({
            model: activeModel,
            input: conversationSteps,
            system_instruction: params.systemInstruction,
            tools: allowToolsThisRound,
            generation_config: {
              thinking_level: 'low',
            },
            stream: true,
            store: false,
          });
        } else {
          throw createErr;
        }
      }

      let roundText = '';
      let completedStepsFromServer: Array<Record<string, unknown>> = [];
      const stepMap = new Map<number, StreamStepAccumulator>();

      for await (const event of stream) {
        if (params.signal?.aborted) break;

        if (event.event_type === 'error') {
          const errPayload = (event as unknown as { error?: { message?: string; code?: string } }).error;
          throw new Error(errPayload?.message || 'Gemini stream error event.');
        }

        if (event.event_type === 'step.start') {
          const idx = typeof event.index === 'number' ? event.index : stepMap.size;
          const stepObj = (event.step || {}) as Record<string, unknown>;
          stepMap.set(idx, {
            index: idx,
            type: typeof stepObj.type === 'string' ? stepObj.type : '',
            id: typeof stepObj.id === 'string' ? stepObj.id : undefined,
            name: typeof stepObj.name === 'string' ? stepObj.name : undefined,
            argumentsObj:
              stepObj.arguments && typeof stepObj.arguments === 'object' && !Array.isArray(stepObj.arguments)
                ? { ...(stepObj.arguments as Record<string, unknown>) }
                : undefined,
            argumentsRaw: '',
            signature: typeof stepObj.signature === 'string' ? stepObj.signature : undefined,
            summary: Array.isArray(stepObj.summary)
              ? [...(stepObj.summary as Array<Record<string, unknown>>)]
              : undefined,
            textParts: [],
            rawStep: { ...stepObj },
          });
        } else if (event.event_type === 'step.delta') {
          const idx = typeof event.index === 'number' ? event.index : stepMap.size - 1;
          const entry = stepMap.get(idx);
          const delta = event.delta as Record<string, unknown> | undefined;
          if (!delta) continue;

          if (
            delta.type === 'text' &&
            typeof delta.text === 'string' &&
            delta.text.length > 0
          ) {
            if (!roundText && fullText.length > 0 && !fullText.endsWith('\n')) {
              fullText += '\n\n';
              params.onDelta('\n\n');
            }
            roundText += delta.text;
            fullText += delta.text;
            params.onDelta(delta.text);
            entry?.textParts.push(delta.text);
          } else if (
            delta.type === 'thought_signature' &&
            typeof delta.signature === 'string' &&
            entry
          ) {
            entry.signature = delta.signature;
          } else if (
            delta.type === 'thought_summary' &&
            delta.content &&
            typeof delta.content === 'object' &&
            entry
          ) {
            entry.summary = entry.summary || [];
            entry.summary.push(delta.content as Record<string, unknown>);
          } else if (delta.type === 'arguments_delta' && entry) {
            if (typeof delta.arguments === 'string') {
              entry.argumentsRaw += delta.arguments;
            } else if (
              delta.arguments &&
              typeof delta.arguments === 'object' &&
              !Array.isArray(delta.arguments)
            ) {
              entry.argumentsObj = {
                ...(entry.argumentsObj || {}),
                ...(delta.arguments as Record<string, unknown>),
              };
            }
          }
        } else if (event.event_type === 'interaction.completed') {
          const interactionObj = (
            event as { interaction?: { steps?: Array<Record<string, unknown>> } }
          ).interaction;
          if (Array.isArray(interactionObj?.steps) && interactionObj.steps.length > 0) {
            completedStepsFromServer = interactionObj.steps;
          }
        }
      }

      if (params.signal?.aborted) break;

      const completedSteps =
        completedStepsFromServer.length > 0
          ? completedStepsFromServer
          : finalizeStreamedSteps(stepMap);

      const functionCalls = completedSteps.filter(
        (step): step is { type: 'function_call'; id: string; name: string; arguments: Record<string, unknown> } =>
          step.type === 'function_call' &&
          typeof step.id === 'string' &&
          typeof step.name === 'string'
      );

      if (functionCalls.length === 0 || !params.executeTool || round >= MAX_ROUNDS - 1) {
        if (!fullText.trim() && roundText.trim()) {
          fullText = roundText.trim();
        }
        break;
      }

      // Append non-input model steps (thought with signature, function_call, etc.) before function_result
      const modelSteps = completedSteps.filter(
        (step) => step.type !== 'user_input' && step.type !== 'function_result'
      );
      for (const s of modelSteps) {
        conversationSteps.push(s as unknown as InteractionStep);
      }

      const toolResults = await Promise.all(
        functionCalls.map(async (call) => {
          const executed = await params.executeTool!(call.name, call.arguments || {});
          if (executed.action) {
            productivityActions.push(executed.action);
            params.onToolActivity?.(executed.action);
          }
          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(executed.output),
          };
        })
      );

      for (const resStep of toolResults) {
        conversationSteps.push(resStep as unknown as InteractionStep);
      }
    }

    const trimmed = fullText.trim();
    if (!trimmed) {
      throw {
        status: 502,
        code: 'GEMINI_EMPTY_RESPONSE',
        message: 'Gemini returned an empty response. Please retry your message.',
      } satisfies GeminiProviderErrorInfo;
    }

    return { text: trimmed, model: activeModel, productivityActions };
  } catch (err) {
    throw mapGeminiError(err);
  }
}

export async function generateAssistantResponse(params: {
  systemInstruction: string;
  priorMessages: ConversationTurnRecord[];
  userMessage: string;
  executeTool?: ToolExecutor;
}): Promise<{ text: string; model: string; productivityActions: ProductivityToolActionRecord[] }> {
  const { ai, model } = createGeminiClient();
  const baseSteps = buildBoundedInteractionSteps(params.priorMessages, params.userMessage);
  type InteractionObj = Exclude<
    Awaited<ReturnType<typeof ai.interactions.get>>,
    AsyncIterable<unknown>
  >;
  type InteractionStep = NonNullable<InteractionObj['steps']>[number];
  const conversationSteps: InteractionStep[] = [...baseSteps];

  const tools = params.executeTool ? PRODUCTIVITY_TOOL_DECLARATIONS : undefined;
  const productivityActions: ProductivityToolActionRecord[] = [];
  const MAX_ROUNDS = 4;
  let activeModel = model;
  let outputText = '';

  try {
    for (let round = 0; round < MAX_ROUNDS; round += 1) {
      const allowToolsThisRound = round < MAX_ROUNDS - 1 ? tools : undefined;
      let interaction;
      try {
        interaction = await ai.interactions.create({
          model: activeModel,
          input: conversationSteps,
          system_instruction: params.systemInstruction,
          tools: allowToolsThisRound,
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
        });
      } catch (createErr) {
        if (
          round === 0 &&
          activeModel !== DEFAULT_INTERACTIONS_MODEL &&
          isModelNotFoundError(createErr)
        ) {
          activeModel = DEFAULT_INTERACTIONS_MODEL;
          interaction = await ai.interactions.create({
            model: activeModel,
            input: conversationSteps,
            system_instruction: params.systemInstruction,
            tools: allowToolsThisRound,
            generation_config: {
              thinking_level: 'low',
            },
            store: false,
          });
        } else {
          throw createErr;
        }
      }

      const steps = (interaction.steps || []) as Array<Record<string, unknown>>;
      const functionCalls = steps.filter(
        (step): step is { type: 'function_call'; id: string; name: string; arguments: Record<string, unknown> } =>
          step.type === 'function_call' &&
          typeof step.id === 'string' &&
          typeof step.name === 'string'
      );

      if (functionCalls.length === 0 || !params.executeTool || round >= MAX_ROUNDS - 1) {
        outputText = interaction.output_text?.trim() || '';
        break;
      }

      const modelSteps = steps.filter(
        (step) => step.type !== 'user_input' && step.type !== 'function_result'
      );
      for (const s of modelSteps) {
        conversationSteps.push(s as unknown as InteractionStep);
      }

      const toolResults = await Promise.all(
        functionCalls.map(async (call) => {
          const executed = await params.executeTool!(call.name, call.arguments || {});
          if (executed.action) {
            productivityActions.push(executed.action);
          }
          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify(executed.output),
          };
        })
      );

      for (const resStep of toolResults) {
        conversationSteps.push(resStep as unknown as InteractionStep);
      }
    }

    if (!outputText) {
      throw {
        status: 502,
        code: 'GEMINI_EMPTY_RESPONSE',
        message: 'Gemini returned an empty response. Please retry your message.',
      } satisfies GeminiProviderErrorInfo;
    }

    return { text: outputText, model: activeModel, productivityActions };
  } catch (err) {
    throw mapGeminiError(err);
  }
}

const MEMORY_SENSITIVE_PATTERN =
  /\b(password|passcode|pin\b|cvv|secret key|private key|api key|credit card|ssn|passport number|bank account number)\b/i;

export async function evaluateMemoryCandidateForTurn(params: {
  userClient: SupabaseClient;
  userId: string;
  userMessage: string;
  memoryEnabled: boolean;
  autoSaveEnabled: boolean;
  requireConfirmation: boolean;
  existingMemories: StoredMemoryRecord[];
  executedProductivityTools?: boolean;
}): Promise<{
  suggestion: MemorySuggestionCandidate | null;
  autoSavedMemory: StoredMemoryRecord | null;
}> {
  if (!params.memoryEnabled) {
    return { suggestion: null, autoSavedMemory: null };
  }

  // Never extract or store sensitive personal credentials
  if (MEMORY_SENSITIVE_PATTERN.test(params.userMessage)) {
    return { suggestion: null, autoSavedMemory: null };
  }

  const explicitRememberCue =
    /\b(remember|save (this|that)|keep in mind|note that|don't forget|ibuka|wibuke|souviens|retiens|kumbuka)\b/i.test(
      params.userMessage
    );

  // Skip second Gemini call if no explicit cue and either autoSave is off OR turn was a productivity tool command
  if ((!params.autoSaveEnabled || params.executedProductivityTools) && !explicitRememberCue) {
    return { suggestion: null, autoSavedMemory: null };
  }

  try {
    const { ai, model } = createGeminiClient();
    const existingList =
      params.existingMemories.length > 0
        ? params.existingMemories
            .map((m) => `- ${m.title}: ${m.content}`)
            .join('\n')
        : 'None';

    const interaction = await ai.interactions.create({
      model,
      input: `User message:\n"""\n${params.userMessage.slice(0, 1500)}\n"""\n\nExisting relevant memories:\n${existingList}`,
      system_instruction:
        'You evaluate whether a user message contains a durable, non-sensitive personal fact, preference, goal, or context worth storing in long-term memory. NEVER extract ephemeral small talk, temporary questions, passwords, PINs, financial secrets, or government IDs. If it already duplicates existing memories, set shouldSave=false. Keep title concise (under 60 chars) and content clear (under 240 chars). Category should be one of: "Personal preferences", "Interests", "Education and learning", "Career and work", "Business and projects", "Goals and ambitions", "Important personal context", "Communication preferences".',
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            shouldSave: { type: 'boolean' },
            title: { type: 'string' },
            content: { type: 'string' },
            category: { type: 'string' },
            importance: { type: 'string', enum: ['low', 'medium', 'high'] },
          },
          required: ['shouldSave'],
        },
      },
      store: false,
    });

    const rawJson = interaction.output_text?.trim();
    if (!rawJson) return { suggestion: null, autoSavedMemory: null };

    const parsed = JSON.parse(rawJson) as {
      shouldSave?: boolean;
      title?: string;
      content?: string;
      category?: string;
      importance?: 'low' | 'medium' | 'high';
    };

    if (
      !parsed.shouldSave ||
      !parsed.title?.trim() ||
      !parsed.content?.trim() ||
      !parsed.category?.trim()
    ) {
      return { suggestion: null, autoSavedMemory: null };
    }

    const candidate: MemorySuggestionCandidate = {
      title: parsed.title.trim().slice(0, 120),
      content: parsed.content.trim().slice(0, 2000),
      category: parsed.category.trim().slice(0, 80),
      importance: ['low', 'medium', 'high'].includes(parsed.importance || '')
        ? (parsed.importance as 'low' | 'medium' | 'high')
        : 'medium',
    };

    if (
      MEMORY_SENSITIVE_PATTERN.test(candidate.title) ||
      MEMORY_SENSITIVE_PATTERN.test(candidate.content)
    ) {
      return { suggestion: null, autoSavedMemory: null };
    }

    // Only auto-save without asking if BOTH auto_save_enabled is true AND require_confirmation is false
    if (params.autoSaveEnabled && !params.requireConfirmation) {
      const { data: saved, error } = await params.userClient
        .from('user_memories')
        .insert({
          user_id: params.userId,
          title: candidate.title,
          content: candidate.content,
          category: candidate.category,
          source: 'assistant_confirmed',
          importance: candidate.importance,
          is_active: true,
        })
        .select('*')
        .single();

      if (!error && saved) {
        return {
          suggestion: null,
          autoSavedMemory: saved as StoredMemoryRecord,
        };
      }
      return { suggestion: null, autoSavedMemory: null };
    }

    // Otherwise require_confirmation is true (or auto_save_enabled is false with explicit cue): ask user first
    return { suggestion: candidate, autoSavedMemory: null };
  } catch {
    // Non-fatal: never break chat responses if optional memory candidate detection fails
    return { suggestion: null, autoSavedMemory: null };
  }
}
