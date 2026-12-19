import type {
  ActivityListResponse,
  ActivityModule,
  ActivityPreferences,
  ActivitySummary,
  GoalCategory,
  GoalLinkEntityType,
  GoalLinkOptions,
  GoalMilestone,
  GoalPriority,
  GoalProgressMode,
  GoalsListResponse,
  GoalStatus,
  MilestoneStatus,
  UserGoal,
} from '../types/goalsActivity';

export class GoalsActivityApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parseJsonResponse<T>(
  response: Response,
  fallbackMessage: string
): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!response.ok) {
    throw new GoalsActivityApiError(
      response.status,
      body.error || fallbackMessage,
      body.code
    );
  }
  return body;
}

// =============================================================================
// PERSONAL GOALS
// =============================================================================

export async function fetchGoals(
  accessToken: string,
  filters?: {
    status?: GoalStatus | 'all';
    category?: GoalCategory | 'all';
    search?: string;
  }
): Promise<GoalsListResponse> {
  const params = new URLSearchParams();
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters?.category && filters.category !== 'all') params.set('category', filters.category);
  if (filters?.search && filters.search.trim()) params.set('search', filters.search.trim());
  const qs = params.toString();
  const resp = await fetch(`/api/goals${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseJsonResponse<GoalsListResponse>(resp, 'Unable to load personal goals.');
}

export async function fetchGoalLinkOptions(
  accessToken: string
): Promise<GoalLinkOptions> {
  const resp = await fetch('/api/goals/link-options', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseJsonResponse<GoalLinkOptions>(resp, 'Unable to load linkable items.');
}

export interface CreateGoalPayload {
  title: string;
  description?: string;
  category?: GoalCategory;
  priority?: GoalPriority;
  progress_mode?: GoalProgressMode;
  progress_percent?: number;
  start_date?: string | null;
  target_date?: string | null;
  linked_savings_goal_id?: string | null;
}

export async function createGoal(
  accessToken: string,
  payload: CreateGoalPayload
): Promise<UserGoal> {
  const resp = await fetch('/api/goals', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ goal: UserGoal }>(
    resp,
    'Unable to create personal goal.'
  );
  return data.goal;
}

export interface UpdateGoalPayload {
  title?: string;
  description?: string;
  category?: GoalCategory;
  priority?: GoalPriority;
  status?: GoalStatus;
  progress_mode?: GoalProgressMode;
  progress_percent?: number;
  start_date?: string | null;
  target_date?: string | null;
  linked_savings_goal_id?: string | null;
}

export async function updateGoal(
  accessToken: string,
  goalId: string,
  payload: UpdateGoalPayload
): Promise<UserGoal> {
  const resp = await fetch(`/api/goals/${encodeURIComponent(goalId)}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonResponse<{ goal: UserGoal }>(
    resp,
    'Unable to update personal goal.'
  );
  return data.goal;
}

export async function deleteGoal(
  accessToken: string,
  goalId: string
): Promise<string> {
  const resp = await fetch(`/api/goals/${encodeURIComponent(goalId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseJsonResponse<{ deletedId: string }>(
    resp,
    'Unable to delete personal goal.'
  );
  return data.deletedId;
}

export async function createGoalMilestone(
  accessToken: string,
  goalId: string,
  payload: {
    title: string;
    description?: string;
    due_date?: string | null;
    status?: MilestoneStatus;
  }
): Promise<{ milestone: GoalMilestone; goal: UserGoal }> {
  const resp = await fetch(`/api/goals/${encodeURIComponent(goalId)}/milestones`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ milestone: GoalMilestone; goal: UserGoal }>(
    resp,
    'Unable to add milestone.'
  );
}

export async function updateGoalMilestone(
  accessToken: string,
  goalId: string,
  milestoneId: string,
  payload: {
    title?: string;
    description?: string;
    due_date?: string | null;
    status?: MilestoneStatus;
  }
): Promise<{ milestone: GoalMilestone; goal: UserGoal }> {
  const resp = await fetch(
    `/api/goals/${encodeURIComponent(goalId)}/milestones/${encodeURIComponent(milestoneId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  return parseJsonResponse<{ milestone: GoalMilestone; goal: UserGoal }>(
    resp,
    'Unable to update milestone.'
  );
}

export async function deleteGoalMilestone(
  accessToken: string,
  goalId: string,
  milestoneId: string
): Promise<{ deletedId: string; goal: UserGoal }> {
  const resp = await fetch(
    `/api/goals/${encodeURIComponent(goalId)}/milestones/${encodeURIComponent(milestoneId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return parseJsonResponse<{ deletedId: string; goal: UserGoal }>(
    resp,
    'Unable to delete milestone.'
  );
}

export async function createGoalLink(
  accessToken: string,
  goalId: string,
  entityType: GoalLinkEntityType,
  entityId: string
): Promise<UserGoal> {
  const resp = await fetch(`/api/goals/${encodeURIComponent(goalId)}/links`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ entity_type: entityType, entity_id: entityId }),
  });
  const data = await parseJsonResponse<{ goal: UserGoal }>(
    resp,
    'Unable to link item to goal.'
  );
  return data.goal;
}

export async function deleteGoalLink(
  accessToken: string,
  goalId: string,
  linkId: string
): Promise<UserGoal> {
  const resp = await fetch(
    `/api/goals/${encodeURIComponent(goalId)}/links/${encodeURIComponent(linkId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const data = await parseJsonResponse<{ deletedId: string; goal: UserGoal }>(
    resp,
    'Unable to unlink item from goal.'
  );
  return data.goal;
}

// =============================================================================
// UNIFIED ACTIVITY LOG
// =============================================================================

export async function fetchActivityLogs(
  accessToken: string,
  filters?: {
    module?: ActivityModule | '';
    eventType?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }
): Promise<ActivityListResponse> {
  const params = new URLSearchParams();
  if (filters?.module) params.set('module', filters.module);
  if (filters?.eventType && filters.eventType.trim()) {
    params.set('event_type', filters.eventType.trim());
  }
  if (filters?.from) params.set('from', filters.from);
  if (filters?.to) params.set('to', filters.to);
  if (filters?.page) params.set('page', String(filters.page));
  if (filters?.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  const resp = await fetch(`/api/activity${qs ? `?${qs}` : ''}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseJsonResponse<ActivityListResponse>(resp, 'Unable to load activity history.');
}

export async function fetchActivitySummary(
  accessToken: string,
  days = 30
): Promise<ActivitySummary> {
  const resp = await fetch(`/api/activity/summary?days=${encodeURIComponent(String(days))}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseJsonResponse<{ summary: ActivitySummary }>(
    resp,
    'Unable to load activity summary.'
  );
  return data.summary;
}

export async function updateActivityPreferences(
  accessToken: string,
  patch: Partial<Pick<ActivityPreferences, 'logging_enabled' | 'retention_days' | 'excluded_modules'>>
): Promise<ActivityPreferences> {
  const resp = await fetch('/api/activity/preferences', {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(patch),
  });
  const data = await parseJsonResponse<{ preferences: ActivityPreferences }>(
    resp,
    'Unable to update activity preferences.'
  );
  return data.preferences;
}

export async function purgeActivityLogs(
  accessToken: string,
  payload: { mode: 'expired' | 'older_than_days' | 'all'; days?: number }
): Promise<{ deletedCount: number; cutoffIso: string | null }> {
  const resp = await fetch('/api/activity/purge', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return parseJsonResponse<{ deletedCount: number; cutoffIso: string | null }>(
    resp,
    'Unable to purge activity records.'
  );
}

export async function deleteActivityLog(
  accessToken: string,
  id: string
): Promise<string> {
  const resp = await fetch(`/api/activity/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseJsonResponse<{ deletedId: string }>(
    resp,
    'Unable to delete activity record.'
  );
  return data.deletedId;
}
