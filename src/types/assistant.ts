import type { MemoryImportance } from './memory';
import type { MusicCommandPayload } from './music';

export interface MemorySuggestionCandidate {
  title: string;
  content: string;
  category: string;
  importance: MemoryImportance;
}

export interface AutoSavedMemorySummary {
  id: string;
  title: string;
  category: string;
}

export interface ProductivityToolActionRecord {
  tool: string;
  summary: string;
  entityType: 'task' | 'event' | 'reminder' | 'briefing' | 'finance' | 'music' | 'browser' | 'goal' | 'activity';
  entityId?: string;
  musicCommand?: MusicCommandPayload;
}

export interface AssistantMessageMetadata {
  model?: string;
  used_memory_count?: number;
  memory_suggestion?: MemorySuggestionCandidate;
  auto_saved_memory?: AutoSavedMemorySummary;
  productivity_actions?: ProductivityToolActionRecord[];
}

export interface AiConversation {
  id: string;
  user_id: string;
  title: string;
  last_message_at: string;
  created_at: string;
  updated_at: string;
}

export interface AiMessage {
  id: string;
  conversation_id: string;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  metadata: AssistantMessageMetadata;
  created_at: string;
}

export interface ConversationDetailResponse {
  conversation: AiConversation;
  messages: AiMessage[];
}

export interface StreamCallbacks {
  onStart?: (payload: {
    userMessage: AiMessage;
    conversationTitle: string;
    usedMemoryCount: number;
  }) => void;
  onTool?: (payload: { action: ProductivityToolActionRecord }) => void;
  onDelta?: (chunk: string) => void;
  onDone?: (payload: {
    userMessage: AiMessage;
    assistantMessage: AiMessage;
    conversationTitle: string;
    memorySuggestion: MemorySuggestionCandidate | null;
    autoSavedMemory: AutoSavedMemorySummary | null;
    productivityActions?: ProductivityToolActionRecord[];
  }) => void;
  onError?: (payload: {
    code?: string;
    error: string;
    userMessage?: AiMessage;
    conversationTitle?: string;
  }) => void;
}
