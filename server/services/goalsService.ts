import type { SupabaseClient } from '@supabase/supabase-js';

export type GoalCategory =
  | 'Personal'
  | 'Career'
  | 'Education'
  | 'Business'
  | 'Health & Fitness'
  | 'Family'
  | 'Financial'
  | 'Travel'
  | 'Other';

export type GoalPriority = 'low' | 'medium' | 'high' | 'urgent';
export type GoalStatus = 'active' | 'paused' | 'completed' | 'archived';
export type GoalProgressMode = 'auto' | 'manual';
export type MilestoneStatus = 'pending' | 'in_progress' | 'completed';
export type GoalLinkEntityType = 'task' | 'reminder' | 'savings_goal';

export interface GoalMilestoneRecord {
  id: string;
  goal_id: string;
  user_id: string;
  title: string;
  description: string;
  due_date: string | null;
  status: MilestoneStatus;
  sort_order: number;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GoalLinkRecord {
  id: string;
  goal_id: string;
  user_id: string;
  entity_type: GoalLinkEntityType;
  entity_id: string;
  entity_title?: string;
  entity_status?: string;
  created_at: string;
}

export interface UserGoalRecord {
  id: string;
  user_id: string;
  title: string;
  description: string;
  category: GoalCategory;
  priority: GoalPriority;
  status: GoalStatus;
  progress_mode: GoalProgressMode;
  progress_percent: number;
  start_date: string | null;
  target_date: string | null;
  linked_savings_goal_id: string | null;
  completed_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  milestones: GoalMilestoneRecord[];
  links: GoalLinkRecord[];
  is_overdue: boolean;
}

export interface GoalsSummary {
  total: number;
  active: number;
  paused: number;
  completed: number;
  archived: number;
  overdue: number;
  averageProgress: number;
  upcomingMilestones: Array<GoalMilestoneRecord & { goal_title: string; goal_category: GoalCategory }>;
}

export function isMissingGoalsTableError(error: { code?: string } | null): boolean {
  return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01'));
}

export function todayYmdUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function computeMilestoneProgressPercent(milestones: Array<{ status: MilestoneStatus }>): number {
  if (milestones.length === 0) return 0;
  const completed = milestones.filter((m) => m.status === 'completed').length;
  return Math.round((completed / milestones.length) * 100);
}

export function isGoalOverdue(goal: {
  status: GoalStatus;
  target_date: string | null;
}, referenceYmd = todayYmdUtc()): boolean {
  if (goal.status !== 'active') return false;
  if (!goal.target_date) return false;
  return goal.target_date < referenceYmd;
}

export async function recalculateGoalProgressIfAuto(
  userClient: SupabaseClient,
  userId: string,
  goalId: string
): Promise<void> {
  const { data: goal, error: gErr } = await userClient
    .from('user_goals')
    .select('id, progress_mode, status')
    .eq('id', goalId)
    .eq('user_id', userId)
    .maybeSingle();
  if (gErr || !goal || goal.progress_mode !== 'auto') return;

  const { data: milestones, error: mErr } = await userClient
    .from('goal_milestones')
    .select('status')
    .eq('goal_id', goalId)
    .eq('user_id', userId);
  if (mErr) return;

  const pct = computeMilestoneProgressPercent((milestones || []) as Array<{ status: MilestoneStatus }>);
  await userClient
    .from('user_goals')
    .update({ progress_percent: pct })
    .eq('id', goalId)
    .eq('user_id', userId);
}

async function resolveLinkTitles(
  userClient: SupabaseClient,
  userId: string,
  links: Array<{ id: string; goal_id: string; user_id: string; entity_type: GoalLinkEntityType; entity_id: string; created_at: string }>
): Promise<GoalLinkRecord[]> {
  if (links.length === 0) return [];

  const taskIds = links.filter((l) => l.entity_type === 'task').map((l) => l.entity_id);
  const remIds = links.filter((l) => l.entity_type === 'reminder').map((l) => l.entity_id);
  const savIds = links.filter((l) => l.entity_type === 'savings_goal').map((l) => l.entity_id);

  const [tasksRes, remRes, savRes] = await Promise.all([
    taskIds.length > 0
      ? userClient.from('user_tasks').select('id, title, status').eq('user_id', userId).in('id', taskIds)
      : Promise.resolve({ data: [] as Array<{ id: string; title: string; status: string }> }),
    remIds.length > 0
      ? userClient.from('user_reminders').select('id, title, status').eq('user_id', userId).in('id', remIds)
      : Promise.resolve({ data: [] as Array<{ id: string; title: string; status: string }> }),
    savIds.length > 0
      ? userClient.from('savings_goals').select('id, name, status').eq('user_id', userId).in('id', savIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string; status: string }> }),
  ]);

  const taskMap = new Map((tasksRes.data || []).map((t) => [t.id, { title: t.title, status: t.status }]));
  const remMap = new Map((remRes.data || []).map((r) => [r.id, { title: r.title, status: r.status }]));
  const savMap = new Map((savRes.data || []).map((s) => [s.id, { title: s.name, status: s.status }]));

  return links.map((link) => {
    const meta =
      link.entity_type === 'task'
        ? taskMap.get(link.entity_id)
        : link.entity_type === 'reminder'
          ? remMap.get(link.entity_id)
          : savMap.get(link.entity_id);
    return {
      ...link,
      entity_title: meta?.title || undefined,
      entity_status: meta?.status || undefined,
    };
  });
}

export async function verifyLinkedEntityOwnership(
  userClient: SupabaseClient,
  userId: string,
  entityType: GoalLinkEntityType,
  entityId: string
): Promise<{ exists: boolean; title?: string }> {
  const table =
    entityType === 'task'
      ? 'user_tasks'
      : entityType === 'reminder'
        ? 'user_reminders'
        : 'savings_goals';
  const selectCol = entityType === 'savings_goal' ? 'id, name' : 'id, title';
  const { data, error } = await userClient
    .from(table)
    .select(selectCol)
    .eq('id', entityId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data) return { exists: false };
  const row = data as unknown as Record<string, string>;
  return { exists: true, title: entityType === 'savings_goal' ? row.name : row.title };
}

export async function listUserGoalsWithDetails(
  userClient: SupabaseClient,
  userId: string,
  filters?: {
    status?: GoalStatus | 'all';
    category?: GoalCategory | 'all';
    search?: string;
  }
): Promise<{
  goals: UserGoalRecord[];
  summary: GoalsSummary;
}> {
  const [goalsRes, milestonesRes, linksRes] = await Promise.all([
    userClient
      .from('user_goals')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    userClient
      .from('goal_milestones')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    userClient
      .from('goal_links')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ]);

  if (goalsRes.error) throw goalsRes.error;
  if (milestonesRes.error) throw milestonesRes.error;
  if (linksRes.error) throw linksRes.error;

  const today = todayYmdUtc();
  const resolvedLinks = await resolveLinkTitles(
    userClient,
    userId,
    (linksRes.data || []) as Array<{
      id: string;
      goal_id: string;
      user_id: string;
      entity_type: GoalLinkEntityType;
      entity_id: string;
      created_at: string;
    }>
  );

  const milestonesByGoal = new Map<string, GoalMilestoneRecord[]>();
  for (const m of (milestonesRes.data || []) as GoalMilestoneRecord[]) {
    const arr = milestonesByGoal.get(m.goal_id) || [];
    arr.push(m);
    milestonesByGoal.set(m.goal_id, arr);
  }

  const linksByGoal = new Map<string, GoalLinkRecord[]>();
  for (const l of resolvedLinks) {
    const arr = linksByGoal.get(l.goal_id) || [];
    arr.push(l);
    linksByGoal.set(l.goal_id, arr);
  }

  const allGoals: UserGoalRecord[] = ((goalsRes.data || []) as Array<Record<string, unknown>>).map((row) => {
    const id = String(row.id);
    const status = row.status as GoalStatus;
    const target_date = (row.target_date as string) || null;
    return {
      ...(row as unknown as Omit<UserGoalRecord, 'milestones' | 'links' | 'is_overdue'>),
      milestones: milestonesByGoal.get(id) || [],
      links: linksByGoal.get(id) || [],
      is_overdue: isGoalOverdue({ status, target_date }, today),
    };
  });

  const nonArchived = allGoals.filter((g) => g.status !== 'archived');
  const activeGoals = allGoals.filter((g) => g.status === 'active');
  const avgProgress =
    activeGoals.length > 0
      ? Math.round(activeGoals.reduce((sum, g) => sum + g.progress_percent, 0) / activeGoals.length)
      : nonArchived.length > 0
        ? Math.round(nonArchived.reduce((sum, g) => sum + g.progress_percent, 0) / nonArchived.length)
        : 0;

  const upcomingMilestones = allGoals
    .filter((g) => g.status === 'active')
    .flatMap((g) =>
      g.milestones
        .filter((m) => m.status !== 'completed')
        .map((m) => ({
          ...m,
          goal_title: g.title,
          goal_category: g.category,
        }))
    )
    .sort((a, b) => {
      if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date);
      if (a.due_date) return -1;
      if (b.due_date) return 1;
      return a.created_at.localeCompare(b.created_at);
    })
    .slice(0, 8);

  const summary: GoalsSummary = {
    total: allGoals.length,
    active: activeGoals.length,
    paused: allGoals.filter((g) => g.status === 'paused').length,
    completed: allGoals.filter((g) => g.status === 'completed').length,
    archived: allGoals.filter((g) => g.status === 'archived').length,
    overdue: allGoals.filter((g) => g.is_overdue).length,
    averageProgress: avgProgress,
    upcomingMilestones,
  };

  let filtered = allGoals;
  if (filters?.status && filters.status !== 'all') {
    filtered = filtered.filter((g) => g.status === filters.status);
  }
  if (filters?.category && filters.category !== 'all') {
    filtered = filtered.filter((g) => g.category === filters.category);
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    filtered = filtered.filter(
      (g) =>
        g.title.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q) ||
        g.category.toLowerCase().includes(q)
    );
  }

  return { goals: filtered, summary };
}

export async function getUserGoalById(
  userClient: SupabaseClient,
  userId: string,
  goalId: string
): Promise<UserGoalRecord | null> {
  const { goals } = await listUserGoalsWithDetails(userClient, userId);
  return goals.find((g) => g.id === goalId) || null;
}

export async function findUserGoalByTitleOrId(
  userClient: SupabaseClient,
  userId: string,
  input: { goalId?: string; goalTitle?: string }
): Promise<UserGoalRecord | null> {
  const { goals } = await listUserGoalsWithDetails(userClient, userId);
  if (input.goalId) {
    const exact = goals.find((g) => g.id === input.goalId);
    if (exact) return exact;
  }
  const needle = (input.goalTitle || '').trim().toLowerCase();
  if (!needle) return null;
  return (
    goals.find((g) => g.title.toLowerCase() === needle) ||
    goals.find((g) => g.title.toLowerCase().includes(needle)) ||
    null
  );
}
