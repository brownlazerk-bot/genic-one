export type MemoryImportance = 'low' | 'medium' | 'high';

export type MemorySource = 'manual' | 'onboarding' | 'settings' | 'assistant_confirmed';

export const BUILT_IN_MEMORY_CATEGORIES = [
  'Personal preferences',
  'Interests',
  'Education and learning',
  'Career and work',
  'Business and projects',
  'Goals and ambitions',
  'Important personal context',
  'Communication preferences',
] as const;

export interface UserMemory {
  id: string;
  user_id: string;
  title: string;
  content: string;
  category: string;
  source: MemorySource;
  importance: MemoryImportance;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface MemoryPreferences {
  id: string;
  user_id: string;
  memory_enabled: boolean;
  auto_save_enabled: boolean;
  require_confirmation: boolean;
  created_at: string;
  updated_at: string;
}

export interface MemoryStats {
  total: number;
  active: number;
  inactive: number;
}

export interface MemoryListResponse {
  memories: UserMemory[];
  categories: string[];
  stats: MemoryStats;
}

export interface CreateMemoryInput {
  title: string;
  content: string;
  category: string;
  source?: MemorySource;
  importance?: MemoryImportance;
  is_active?: boolean;
  confirmed?: boolean;
}

export interface UpdateMemoryInput {
  title?: string;
  content?: string;
  category?: string;
  importance?: MemoryImportance;
  is_active?: boolean;
}

export interface MemorySearchParams {
  search?: string;
  category?: string;
  active?: 'all' | 'true' | 'false';
  importance?: 'all' | MemoryImportance;
}

export interface MemoryPreferencesUpdateInput {
  memory_enabled?: boolean;
  auto_save_enabled?: boolean;
  require_confirmation?: boolean;
}

export interface RelevantMemoryMatch {
  memory: UserMemory;
  relevanceScore: number;
  matchedTerms: string[];
}

export interface RelevantMemoriesResponse {
  memoryEnabled: boolean;
  matches: RelevantMemoryMatch[];
}
