import { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getServerConfig } from '../config/env.ts';
import type { StoredMemoryRecord } from './memoryRetrieval.ts';

export interface PersonalizationContext {
  displayName: string;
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

  return { ai, model: geminiModel };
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

  const errObj = err as { status?: number; code?: string | number; message?: string } | null;
  const rawMessage = typeof errObj?.message === 'string' ? errObj.message : '';
  const lower = rawMessage.toLowerCase();
  const status = typeof errObj?.status === 'number' ? errObj.status : 0;

  if (
    status === 429 ||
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

  if (status === 404 || lower.includes('not_found') || lower.includes('model')) {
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
  const lines: string[] = [
    'You are GENIC, an intelligent, trustworthy personal assistant for everyday life.',
    'Keep responses accurate, helpful, calm, and respectful.',
    'Do not claim to have completed real-world actions or accessed external systems unless explicitly provided in context.',
    '',
    'LANGUAGE RULES:',
    `- The user's preferred response language is ${LANGUAGE_NAMES[personalization.responseLanguage]}.`,
    '- Understand and respond naturally in English, Kinyarwanda, French, or Swahili.',
    '- Use the user\'s preferred response language by default, EXCEPT when the user writes in or explicitly requests another language in the current message—then respond naturally in that requested language without unnecessary translation.',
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

export function buildBoundedInteractionInput(
  priorMessages: ConversationTurnRecord[],
  currentUserMessage: string
) {
  // Select the most recent turns within character & turn limits to avoid duplicate or bloated context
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

  if (selected.length === 0) {
    return currentUserMessage;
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

export async function generateAssistantStream(params: {
  systemInstruction: string;
  priorMessages: ConversationTurnRecord[];
  userMessage: string;
  onDelta: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<{ text: string; model: string }> {
  const { ai, model } = createGeminiClient();
  const input = buildBoundedInteractionInput(params.priorMessages, params.userMessage);

  try {
    const stream = await ai.interactions.create({
      model,
      input,
      system_instruction: params.systemInstruction,
      stream: true,
      store: false,
    });

    let fullText = '';
    for await (const event of stream) {
      if (params.signal?.aborted) {
        break;
      }
      if (
        event.event_type === 'step.delta' &&
        event.delta?.type === 'text' &&
        typeof event.delta.text === 'string' &&
        event.delta.text.length > 0
      ) {
        fullText += event.delta.text;
        params.onDelta(event.delta.text);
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

    return { text: trimmed, model };
  } catch (err) {
    throw mapGeminiError(err);
  }
}

export async function generateAssistantResponse(params: {
  systemInstruction: string;
  priorMessages: ConversationTurnRecord[];
  userMessage: string;
}): Promise<{ text: string; model: string }> {
  const { ai, model } = createGeminiClient();
  const input = buildBoundedInteractionInput(params.priorMessages, params.userMessage);

  try {
    const interaction = await ai.interactions.create({
      model,
      input,
      system_instruction: params.systemInstruction,
      store: false,
    });

    const trimmed = interaction.output_text?.trim() || '';
    if (!trimmed) {
      throw {
        status: 502,
        code: 'GEMINI_EMPTY_RESPONSE',
        message: 'Gemini returned an empty response. Please retry your message.',
      } satisfies GeminiProviderErrorInfo;
    }

    return { text: trimmed, model };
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

  // If auto_save_enabled is false, do NOT propose automatic memory extraction unless the user explicitly asked to remember something
  if (!params.autoSaveEnabled && !explicitRememberCue) {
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
