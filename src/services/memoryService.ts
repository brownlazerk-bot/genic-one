import type {
  CreateMemoryInput,
  MemoryListResponse,
  MemoryPreferences,
  MemoryPreferencesUpdateInput,
  MemorySearchParams,
  RelevantMemoriesResponse,
  UpdateMemoryInput,
  UserMemory,
} from '../types/memory';

async function parseJsonOrThrow<T>(response: Response, fallbackMessage: string): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!response.ok) {
    throw new Error(body.error || fallbackMessage);
  }
  return body;
}

export async function fetchMemories(
  accessToken: string,
  params: MemorySearchParams = {}
): Promise<MemoryListResponse> {
  const query = new URLSearchParams();
  if (params.search?.trim()) query.set('search', params.search.trim());
  if (params.category && params.category !== 'all') query.set('category', params.category);
  if (params.active && params.active !== 'all') query.set('active', params.active);
  if (params.importance && params.importance !== 'all') {
    query.set('importance', params.importance);
  }

  const suffix = query.toString() ? `?${query.toString()}` : '';
  const response = await fetch(`/api/memories${suffix}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
  });

  return parseJsonOrThrow<MemoryListResponse>(response, 'Unable to load memories.');
}

export async function searchMemories(
  accessToken: string,
  searchTerm: string,
  filters: Omit<MemorySearchParams, 'search'> = {}
): Promise<MemoryListResponse> {
  return fetchMemories(accessToken, {
    ...filters,
    search: searchTerm,
  });
}

export async function createMemory(
  accessToken: string,
  input: CreateMemoryInput
): Promise<UserMemory> {
  const response = await fetch('/api/memories', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(input),
  });

  const data = await parseJsonOrThrow<{ memory: UserMemory }>(
    response,
    'Unable to save memory.'
  );
  return data.memory;
}

export async function updateMemory(
  accessToken: string,
  memoryId: string,
  input: UpdateMemoryInput
): Promise<UserMemory> {
  const response = await fetch(`/api/memories/${encodeURIComponent(memoryId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(input),
  });

  const data = await parseJsonOrThrow<{ memory: UserMemory }>(
    response,
    'Unable to update memory.'
  );
  return data.memory;
}

export async function deleteMemory(
  accessToken: string,
  memoryId: string
): Promise<string> {
  const response = await fetch(`/api/memories/${encodeURIComponent(memoryId)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
  });

  const data = await parseJsonOrThrow<{ deletedId: string }>(
    response,
    'Unable to delete memory.'
  );
  return data.deletedId;
}

/**
 * Clean Phase 3 retrieval interface for future AI Assistant integration.
 * Queries only active memories belonging to the authenticated user.
 */
export async function retrieveRelevantMemories(
  accessToken: string,
  query: string,
  options: { limit?: number; categories?: string[] } = {}
): Promise<RelevantMemoriesResponse> {
  const response = await fetch('/api/memories/relevant', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify({
      query,
      limit: options.limit ?? 5,
      categories: options.categories,
    }),
  });

  return parseJsonOrThrow<RelevantMemoriesResponse>(
    response,
    'Unable to retrieve relevant memories.'
  );
}

export async function fetchMemoryPreferences(
  accessToken: string
): Promise<MemoryPreferences> {
  const response = await fetch('/api/memory-preferences', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
  });

  const data = await parseJsonOrThrow<{ preferences: MemoryPreferences }>(
    response,
    'Unable to load memory consent preferences.'
  );
  return data.preferences;
}

export async function updateMemoryPreferences(
  accessToken: string,
  payload: MemoryPreferencesUpdateInput
): Promise<MemoryPreferences> {
  const response = await fetch('/api/memory-preferences', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });

  const data = await parseJsonOrThrow<{ preferences: MemoryPreferences }>(
    response,
    'Unable to update memory consent preferences.'
  );
  return data.preferences;
}
