import type { SupabaseClient } from '@supabase/supabase-js';

export interface StoredMemoryRecord {
  id: string;
  user_id: string;
  title: string;
  content: string;
  category: string;
  source: 'manual' | 'onboarding' | 'settings' | 'assistant_confirmed';
  importance: 'low' | 'medium' | 'high';
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RelevantMemoryMatch {
  memory: StoredMemoryRecord;
  relevanceScore: number;
  matchedTerms: string[];
}

export interface RetrieveRelevantMemoriesOptions {
  query: string;
  limit?: number;
  categories?: string[];
}

export interface RetrieveRelevantMemoriesResult {
  memoryEnabled: boolean;
  matches: RelevantMemoryMatch[];
}

const IMPORTANCE_WEIGHT: Record<'low' | 'medium' | 'high', number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function tokenize(text: string): string[] {
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((token) => token.length >= 2)
    )
  );
}

/**
 * Phase 3-ready retrieval interface for future AI services.
 * Strictly operates via the authenticated user's RLS-scoped Supabase client.
 * Respects memory_preferences.memory_enabled and only returns active memories.
 */
export async function retrieveRelevantMemoriesForUser(
  userClient: SupabaseClient,
  userId: string,
  options: RetrieveRelevantMemoriesOptions
): Promise<RetrieveRelevantMemoriesResult> {
  const { data: prefs, error: prefsErr } = await userClient
    .from('memory_preferences')
    .select('memory_enabled')
    .eq('user_id', userId)
    .maybeSingle();

  if (prefsErr) {
    throw prefsErr;
  }

  if (prefs && prefs.memory_enabled === false) {
    return { memoryEnabled: false, matches: [] };
  }

  let queryBuilder = userClient
    .from('user_memories')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('updated_at', { ascending: false })
    .limit(100);

  if (options.categories && options.categories.length > 0) {
    queryBuilder = queryBuilder.in('category', options.categories);
  }

  const { data: rows, error: memErr } = await queryBuilder;
  if (memErr) {
    throw memErr;
  }

  const memories = (rows || []) as StoredMemoryRecord[];
  const queryTerms = tokenize(options.query);
  const limit = Math.min(Math.max(options.limit ?? 5, 1), 20);

  const scored: RelevantMemoryMatch[] = memories.map((memory) => {
    const titleLower = memory.title.toLowerCase();
    const contentLower = memory.content.toLowerCase();
    const categoryLower = memory.category.toLowerCase();

    const matchedTerms: string[] = [];
    let termScore = 0;

    for (const term of queryTerms) {
      let matched = false;
      if (titleLower.includes(term)) {
        termScore += 4;
        matched = true;
      }
      if (categoryLower.includes(term)) {
        termScore += 2.5;
        matched = true;
      }
      if (contentLower.includes(term)) {
        termScore += 2;
        matched = true;
      }
      if (matched) {
        matchedTerms.push(term);
      }
    }

    const relevanceScore =
      termScore + IMPORTANCE_WEIGHT[memory.importance] * 0.75;

    return {
      memory,
      relevanceScore: Number(relevanceScore.toFixed(2)),
      matchedTerms,
    };
  });

  const filtered = queryTerms.length > 0
    ? scored.filter((item) => item.matchedTerms.length > 0 || item.memory.importance === 'high')
    : scored;

  filtered.sort((a, b) => {
    if (b.relevanceScore !== a.relevanceScore) {
      return b.relevanceScore - a.relevanceScore;
    }
    return (
      new Date(b.memory.updated_at).getTime() -
      new Date(a.memory.updated_at).getTime()
    );
  });

  return {
    memoryEnabled: true,
    matches: filtered.slice(0, limit),
  };
}
