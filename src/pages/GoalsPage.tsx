import {
  AlertTriangle,
  Archive,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Link2,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Target,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  createGoal,
  createGoalLink,
  createGoalMilestone,
  deleteGoal,
  deleteGoalLink,
  deleteGoalMilestone,
  fetchGoalLinkOptions,
  fetchGoals,
  GoalsActivityApiError,
  updateGoal,
  updateGoalMilestone,
} from '../services/goalsActivityService';
import {
  GOAL_CATEGORIES,
  GOAL_PRIORITIES,
  type GoalCategory,
  type GoalLinkEntityType,
  type GoalLinkOptions,
  type GoalPriority,
  type GoalProgressMode,
  type GoalsSummary,
  type GoalStatus,
  type MilestoneStatus,
  type UserGoal,
} from '../types/goalsActivity';
import { cn } from '../utilities/cn';

const PRIORITY_CLASSES: Record<GoalPriority, string> = {
  low: 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  medium:
    'border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300',
  high: 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
  urgent:
    'border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300',
};

const STATUS_CLASSES: Record<GoalStatus, string> = {
  active:
    'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
  paused:
    'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
  completed:
    'border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300',
  archived:
    'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400',
};

interface GoalFormState {
  title: string;
  description: string;
  category: GoalCategory;
  priority: GoalPriority;
  start_date: string;
  target_date: string;
  progress_mode: GoalProgressMode;
  progress_percent: number;
  linked_savings_goal_id: string;
}

const DEFAULT_FORM: GoalFormState = {
  title: '',
  description: '',
  category: 'Personal',
  priority: 'medium',
  start_date: '',
  target_date: '',
  progress_mode: 'auto',
  progress_percent: 0,
  linked_savings_goal_id: '',
};

const EMPTY_SUMMARY: GoalsSummary = {
  total: 0,
  active: 0,
  paused: 0,
  completed: 0,
  archived: 0,
  overdue: 0,
  averageProgress: 0,
  upcomingMilestones: [],
};

export function GoalsPage() {
  const { session } = useAuth();
  const { t } = useLanguage();

  const [goals, setGoals] = useState<UserGoal[]>([]);
  const [summary, setSummary] = useState<GoalsSummary>(EMPTY_SUMMARY);
  const [linkOptions, setLinkOptions] = useState<GoalLinkOptions>({
    tasks: [],
    reminders: [],
    savingsGoals: [],
  });
  const [loading, setLoading] = useState(true);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<GoalStatus | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<GoalCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<UserGoal | null>(null);
  const [formState, setFormState] = useState<GoalFormState>(DEFAULT_FORM);
  const [saving, setSaving] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    type: 'delete' | 'archive';
    goal: UserGoal;
  } | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);

  const [milestoneDrafts, setMilestoneDrafts] = useState<
    Record<string, { title: string; due_date: string }>
  >({});
  const [linkDrafts, setLinkDrafts] = useState<
    Record<string, { entityType: GoalLinkEntityType; entityId: string }>
  >({});
  const [busyGoalId, setBusyGoalId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [listRes, optRes] = await Promise.all([
        fetchGoals(session.access_token, {
          status: statusFilter,
          category: categoryFilter,
          search: searchQuery,
        }),
        fetchGoalLinkOptions(session.access_token).catch(() => ({
          tasks: [],
          reminders: [],
          savingsGoals: [],
        })),
      ]);
      setGoals(listRes.goals);
      setSummary(listRes.summary);
      setLinkOptions(optRes);
      setMigrationRequired(false);
    } catch (err) {
      if (err instanceof GoalsActivityApiError && err.code === 'MIGRATION_REQUIRED') {
        setMigrationRequired(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load goals.');
      }
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, statusFilter, categoryFilter, searchQuery]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onUpdated = () => loadData();
    window.addEventListener('genic:goals-updated', onUpdated);
    return () => window.removeEventListener('genic:goals-updated', onUpdated);
  }, [loadData]);

  const statusLabels: Record<GoalStatus, string> = {
    active: t.goals.statusActive,
    paused: t.goals.statusPaused,
    completed: t.goals.statusCompleted,
    archived: t.goals.statusArchived,
  };

  const priorityLabels: Record<GoalPriority, string> = {
    low: t.goals.priorityLow,
    medium: t.goals.priorityMedium,
    high: t.goals.priorityHigh,
    urgent: t.goals.priorityUrgent,
  };

  const milestoneStatusLabels: Record<MilestoneStatus, string> = {
    pending: t.goals.milestonePending,
    in_progress: t.goals.milestoneInProgress,
    completed: t.goals.milestoneCompleted,
  };

  const openCreateModal = () => {
    setEditingGoal(null);
    setFormState(DEFAULT_FORM);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEditModal = (goal: UserGoal) => {
    setEditingGoal(goal);
    setFormState({
      title: goal.title,
      description: goal.description || '',
      category: goal.category,
      priority: goal.priority,
      start_date: goal.start_date || '',
      target_date: goal.target_date || '',
      progress_mode: goal.progress_mode,
      progress_percent: goal.progress_percent,
      linked_savings_goal_id: goal.linked_savings_goal_id || '',
    });
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSaveGoal = async (e: FormEvent) => {
    e.preventDefault();
    if (!session?.access_token || !formState.title.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const payload = {
        title: formState.title.trim(),
        description: formState.description.trim(),
        category: formState.category,
        priority: formState.priority,
        progress_mode: formState.progress_mode,
        progress_percent: formState.progress_mode === 'manual' ? formState.progress_percent : 0,
        start_date: formState.start_date || null,
        target_date: formState.target_date || null,
        linked_savings_goal_id: formState.linked_savings_goal_id || null,
      };
      if (editingGoal) {
        await updateGoal(session.access_token, editingGoal.id, payload);
      } else {
        const created = await createGoal(session.access_token, payload);
        setExpandedIds((prev) => new Set(prev).add(created.id));
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save goal.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (goal: UserGoal, nextStatus: GoalStatus) => {
    if (!session?.access_token) return;
    setBusyGoalId(goal.id);
    setErrorMsg(null);
    try {
      await updateGoal(session.access_token, goal.id, { status: nextStatus });
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update goal status.');
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleConfirmAction = async () => {
    if (!session?.access_token || !confirmState) return;
    setConfirmPending(true);
    setErrorMsg(null);
    try {
      if (confirmState.type === 'delete') {
        await deleteGoal(session.access_token, confirmState.goal.id);
      } else {
        await updateGoal(session.access_token, confirmState.goal.id, { status: 'archived' });
      }
      setConfirmState(null);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setConfirmPending(false);
    }
  };

  const handleAddMilestone = async (goalId: string) => {
    if (!session?.access_token) return;
    const draft = milestoneDrafts[goalId];
    if (!draft?.title?.trim()) return;
    setBusyGoalId(goalId);
    setErrorMsg(null);
    try {
      await createGoalMilestone(session.access_token, goalId, {
        title: draft.title.trim(),
        due_date: draft.due_date || null,
      });
      setMilestoneDrafts((prev) => ({
        ...prev,
        [goalId]: { title: '', due_date: '' },
      }));
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add milestone.');
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleMilestoneStatus = async (
    goalId: string,
    milestoneId: string,
    status: MilestoneStatus
  ) => {
    if (!session?.access_token) return;
    setBusyGoalId(goalId);
    setErrorMsg(null);
    try {
      await updateGoalMilestone(session.access_token, goalId, milestoneId, { status });
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update milestone.');
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleDeleteMilestone = async (goalId: string, milestoneId: string) => {
    if (!session?.access_token) return;
    setBusyGoalId(goalId);
    setErrorMsg(null);
    try {
      await deleteGoalMilestone(session.access_token, goalId, milestoneId);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete milestone.');
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleAddLink = async (goalId: string) => {
    if (!session?.access_token) return;
    const draft = linkDrafts[goalId] || { entityType: 'task', entityId: '' };
    if (!draft.entityId) return;
    setBusyGoalId(goalId);
    setErrorMsg(null);
    try {
      await createGoalLink(session.access_token, goalId, draft.entityType, draft.entityId);
      setLinkDrafts((prev) => ({
        ...prev,
        [goalId]: { entityType: draft.entityType, entityId: '' },
      }));
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to link item.');
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleRemoveLink = async (goalId: string, linkId: string) => {
    if (!session?.access_token) return;
    setBusyGoalId(goalId);
    setErrorMsg(null);
    try {
      await deleteGoalLink(session.access_token, goalId, linkId);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to unlink item.');
    } finally {
      setBusyGoalId(null);
    }
  };

  const toggleExpanded = (goalId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(goalId)) next.delete(goalId);
      else next.add(goalId);
      return next;
    });
  };

  const savingsGoalNameById = new Map(linkOptions.savingsGoals.map((s) => [s.id, s.name]));

  return (
    <DashboardLayout pageTitle={t.goals.pageTitle}>
      <div className="space-y-6">
        {/* Header */}
        <section className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-400">
              <Target className="w-4 h-4 shrink-0" />
              <span>{t.goals.phaseLabel}</span>
            </div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
              {t.goals.pageTitle}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              {t.goals.subtitle}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.goals.separateNote}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to={`/app/assistant?prompt=${encodeURIComponent(t.goals.aiPromptDefault)}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t.goals.askAiBtn}</span>
            </Link>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
              <span>{t.goals.refreshBtn}</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              disabled={migrationRequired}
              className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{t.goals.newGoalBtn}</span>
            </button>
          </div>
        </section>

        {/* Migration Required Banner */}
        {migrationRequired && (
          <div className="p-5 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                {t.goals.migrationRequiredTitle}
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                {t.goals.migrationRequiredBody}
              </p>
            </div>
          </div>
        )}

        {/* Error Banner */}
        {errorMsg && (
          <div
            role="alert"
            className="p-4 rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Summary Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.goals.summaryActive}</p>
            <p className="font-display text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
              {loading ? '—' : summary.active}
            </p>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.goals.summaryOverdue}</p>
            <p
              className={cn(
                'font-display text-2xl font-semibold tabular-nums',
                summary.overdue > 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-950 dark:text-white'
              )}
            >
              {loading ? '—' : summary.overdue}
            </p>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.goals.summaryCompleted}</p>
            <p className="font-display text-2xl font-semibold tabular-nums text-blue-700 dark:text-blue-400">
              {loading ? '—' : summary.completed}
            </p>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.goals.summaryAvgProgress}</p>
            <p className="font-display text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
              {loading ? '—' : `${summary.averageProgress}%`}
            </p>
          </div>
        </section>

        {/* Upcoming Milestones Strip */}
        {!migrationRequired && summary.upcomingMilestones.length > 0 && (
          <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <Clock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h3>{t.goals.upcomingMilestonesTitle}</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {summary.upcomingMilestones.slice(0, 4).map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1"
                >
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {m.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {m.goal_title}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                    <span>{milestoneStatusLabels[m.status]}</span>
                    {m.due_date && <span className="font-mono">{m.due_date}</span>}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Filters */}
        <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.goals.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 min-h-[40px] text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as GoalStatus | 'all')}
            aria-label={t.goals.filterAllStatuses}
            className="w-full px-3 py-2 min-h-[40px] text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <option value="all">{t.goals.filterAllStatuses}</option>
            <option value="active">{t.goals.statusActive}</option>
            <option value="paused">{t.goals.statusPaused}</option>
            <option value="completed">{t.goals.statusCompleted}</option>
            <option value="archived">{t.goals.statusArchived}</option>
          </select>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as GoalCategory | 'all')}
            aria-label={t.goals.filterAllCategories}
            className="w-full px-3 py-2 min-h-[40px] text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <option value="all">{t.goals.filterAllCategories}</option>
            {GOAL_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </section>

        {/* Goals List */}
        {loading ? (
          <div className="space-y-3">
            <div className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse" />
            <div className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse" />
          </div>
        ) : goals.length === 0 ? (
          <section className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center space-y-3">
            <Target className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.goals.emptyTitle}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t.goals.emptyBody}
            </p>
            {!migrationRequired && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t.goals.newGoalBtn}</span>
              </button>
            )}
          </section>
        ) : (
          <div className="space-y-4">
            {goals.map((goal) => {
              const expanded = expandedIds.has(goal.id);
              const isBusy = busyGoalId === goal.id;
              const mDraft = milestoneDrafts[goal.id] || { title: '', due_date: '' };
              const lDraft = linkDrafts[goal.id] || { entityType: 'task' as GoalLinkEntityType, entityId: '' };
              const completedMilestones = goal.milestones.filter((m) => m.status === 'completed').length;

              const currentOptions =
                lDraft.entityType === 'task'
                  ? linkOptions.tasks.map((x) => ({ id: x.id, label: x.title }))
                  : lDraft.entityType === 'reminder'
                    ? linkOptions.reminders.map((x) => ({ id: x.id, label: x.title }))
                    : linkOptions.savingsGoals.map((x) => ({ id: x.id, label: x.name }));

              return (
                <article
                  key={goal.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden"
                >
                  <div className="p-5 space-y-4">
                    <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                            {goal.title}
                          </h3>
                          <span
                            className={cn(
                              'px-2 py-0.5 text-[11px] font-medium rounded-md border',
                              STATUS_CLASSES[goal.status]
                            )}
                          >
                            {statusLabels[goal.status]}
                          </span>
                          <span
                            className={cn(
                              'px-2 py-0.5 text-[11px] font-medium rounded-md border',
                              PRIORITY_CLASSES[goal.priority]
                            )}
                          >
                            {priorityLabels[goal.priority]}
                          </span>
                          {goal.is_overdue && (
                            <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300">
                              {t.goals.overdueBadge}
                            </span>
                          )}
                        </div>
                        {goal.description && (
                          <p className="text-sm text-slate-600 dark:text-slate-400">
                            {goal.description}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                          <span>{goal.category}</span>
                          {goal.target_date && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Calendar className="w-3.5 h-3.5" />
                              {t.goals.targetDateLabel}: {goal.target_date}
                            </span>
                          )}
                          <span>
                            {goal.milestones.length} {t.goals.milestonesTitle.toLowerCase()} ({completedMilestones} ✓)
                          </span>
                          {goal.linked_savings_goal_id && savingsGoalNameById.has(goal.linked_savings_goal_id) && (
                            <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400">
                              <Link2 className="w-3.5 h-3.5" />
                              {savingsGoalNameById.get(goal.linked_savings_goal_id)}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Goal Actions */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {goal.status === 'active' && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickStatus(goal, 'completed')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{t.goals.completeBtn}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleQuickStatus(goal, 'paused')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                            >
                              <PauseCircle className="w-3.5 h-3.5" />
                              <span>{t.goals.pauseBtn}</span>
                            </button>
                          </>
                        )}
                        {(goal.status === 'paused' || goal.status === 'completed' || goal.status === 'archived') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickStatus(goal, 'active')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-blue-200 dark:border-blue-500/30 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer disabled:opacity-50"
                          >
                            <PlayCircle className="w-3.5 h-3.5" />
                            <span>{t.goals.resumeBtn}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(goal)}
                          aria-label={t.goals.editBtn}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {goal.status !== 'archived' && (
                          <button
                            type="button"
                            onClick={() => setConfirmState({ type: 'archive', goal })}
                            aria-label={t.goals.archiveBtn}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmState({ type: 'delete', goal })}
                          aria-label={t.goals.deleteBtn}
                          className="p-1.5 rounded-lg border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleExpanded(goal.id)}
                          aria-expanded={expanded}
                          aria-label={expanded ? 'Collapse details' : 'Expand details'}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          {expanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-slate-400">
                          {t.goals.progressLabel} ·{' '}
                          {goal.progress_mode === 'auto'
                            ? t.goals.autoModeLabel
                            : t.goals.manualModeLabel}
                        </span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {goal.progress_percent}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-300',
                            goal.status === 'completed'
                              ? 'bg-emerald-600 dark:bg-emerald-500'
                              : goal.is_overdue
                                ? 'bg-red-600 dark:bg-red-500'
                                : 'bg-blue-600 dark:bg-blue-500'
                          )}
                          style={{ width: `${Math.max(0, Math.min(100, goal.progress_percent))}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Expanded Milestones & Links */}
                  {expanded && (
                    <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
                      {/* Milestones */}
                      <div className="space-y-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {t.goals.milestonesTitle}
                        </h4>
                        {goal.milestones.length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {t.goals.noMilestones}
                          </p>
                        ) : (
                          <ul className="space-y-2">
                            {goal.milestones.map((m) => (
                              <li
                                key={m.id}
                                className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <p
                                    className={cn(
                                      'text-xs font-medium truncate',
                                      m.status === 'completed'
                                        ? 'line-through text-slate-400 dark:text-slate-500'
                                        : 'text-slate-900 dark:text-slate-100'
                                    )}
                                  >
                                    {m.title}
                                  </p>
                                  {m.due_date && (
                                    <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                                      {m.due_date}
                                    </p>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <select
                                    value={m.status}
                                    disabled={isBusy}
                                    onChange={(e) =>
                                      handleMilestoneStatus(
                                        goal.id,
                                        m.id,
                                        e.target.value as MilestoneStatus
                                      )
                                    }
                                    aria-label={`Status for ${m.title}`}
                                    className="px-2 py-1 text-[11px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-200"
                                  >
                                    <option value="pending">{t.goals.milestonePending}</option>
                                    <option value="in_progress">{t.goals.milestoneInProgress}</option>
                                    <option value="completed">{t.goals.milestoneCompleted}</option>
                                  </select>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteMilestone(goal.id, m.id)}
                                    aria-label="Delete milestone"
                                    className="p-1 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <input
                            type="text"
                            value={mDraft.title}
                            onChange={(e) =>
                              setMilestoneDrafts((prev) => ({
                                ...prev,
                                [goal.id]: { ...mDraft, title: e.target.value },
                              }))
                            }
                            placeholder={t.goals.milestonePlaceholder}
                            className="flex-1 px-3 py-1.5 min-h-[36px] text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="date"
                            value={mDraft.due_date}
                            onChange={(e) =>
                              setMilestoneDrafts((prev) => ({
                                ...prev,
                                [goal.id]: { ...mDraft, due_date: e.target.value },
                              }))
                            }
                            className="px-2.5 py-1.5 min-h-[36px] text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            disabled={isBusy || !mDraft.title.trim()}
                            onClick={() => handleAddMilestone(goal.id)}
                            className="px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer shrink-0"
                          >
                            {t.goals.addMilestoneBtn}
                          </button>
                        </div>
                      </div>

                      {/* Linked Items */}
                      <div className="space-y-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {t.goals.linksTitle}
                        </h4>
                        {goal.links.length === 0 ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {t.goals.noLinks}
                          </p>
                        ) : (
                          <ul className="space-y-2">
                            {goal.links.map((link) => (
                              <li
                                key={link.id}
                                className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                    {link.entity_title || link.entity_id}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {link.entity_type === 'task'
                                      ? t.goals.linkTypeTask
                                      : link.entity_type === 'reminder'
                                        ? t.goals.linkTypeReminder
                                        : t.goals.linkTypeSavingsGoal}
                                    {link.entity_status ? ` · ${link.entity_status}` : ''}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRemoveLink(goal.id, link.id)}
                                  aria-label={t.goals.unlinkBtn}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] text-slate-500 hover:text-red-600 dark:hover:text-red-400 cursor-pointer shrink-0"
                                >
                                  <Unlink className="w-3.5 h-3.5" />
                                  <span>{t.goals.unlinkBtn}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2 pt-1">
                          <select
                            value={lDraft.entityType}
                            onChange={(e) =>
                              setLinkDrafts((prev) => ({
                                ...prev,
                                [goal.id]: {
                                  entityType: e.target.value as GoalLinkEntityType,
                                  entityId: '',
                                },
                              }))
                            }
                            aria-label="Link item type"
                            className="px-2.5 py-1.5 min-h-[36px] text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          >
                            <option value="task">{t.goals.linkTypeTask}</option>
                            <option value="reminder">{t.goals.linkTypeReminder}</option>
                            <option value="savings_goal">{t.goals.linkTypeSavingsGoal}</option>
                          </select>
                          <select
                            value={lDraft.entityId}
                            onChange={(e) =>
                              setLinkDrafts((prev) => ({
                                ...prev,
                                [goal.id]: { ...lDraft, entityId: e.target.value },
                              }))
                            }
                            aria-label={t.goals.selectItemPlaceholder}
                            className="flex-1 min-w-0 px-2.5 py-1.5 min-h-[36px] text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          >
                            <option value="">{t.goals.selectItemPlaceholder}</option>
                            {currentOptions.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={isBusy || !lDraft.entityId}
                            onClick={() => handleAddLink(goal.id)}
                            className="px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer shrink-0"
                          >
                            {t.goals.addLinkBtn}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                {editingGoal ? t.goals.editGoalTitle : t.goals.createGoalTitle}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label={t.common.cancel}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveGoal} className="p-5 space-y-4">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.goals.titleLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={formState.title}
                  onChange={(e) => setFormState((s) => ({ ...s, title: e.target.value }))}
                  placeholder={t.goals.titlePlaceholder}
                  className="w-full px-3 py-2 min-h-[40px] text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.goals.descriptionLabel}
                </label>
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={formState.description}
                  onChange={(e) => setFormState((s) => ({ ...s, description: e.target.value }))}
                  placeholder={t.goals.descriptionPlaceholder}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 resize-y"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.goals.categoryLabel}
                  </label>
                  <select
                    value={formState.category}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, category: e.target.value as GoalCategory }))
                    }
                    className="w-full px-3 py-2 min-h-[40px] text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {GOAL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.goals.priorityLabel}
                  </label>
                  <select
                    value={formState.priority}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, priority: e.target.value as GoalPriority }))
                    }
                    className="w-full px-3 py-2 min-h-[40px] text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {GOAL_PRIORITIES.map((prio) => (
                      <option key={prio} value={prio}>
                        {priorityLabels[prio]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.goals.startDateLabel}
                  </label>
                  <input
                    type="date"
                    value={formState.start_date}
                    onChange={(e) => setFormState((s) => ({ ...s, start_date: e.target.value }))}
                    className="w-full px-3 py-2 min-h-[40px] text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.goals.targetDateLabel}
                  </label>
                  <input
                    type="date"
                    value={formState.target_date}
                    onChange={(e) => setFormState((s) => ({ ...s, target_date: e.target.value }))}
                    className="w-full px-3 py-2 min-h-[40px] text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.goals.progressModeLabel}
                </label>
                <select
                  value={formState.progress_mode}
                  onChange={(e) =>
                    setFormState((s) => ({
                      ...s,
                      progress_mode: e.target.value as GoalProgressMode,
                    }))
                  }
                  className="w-full px-3 py-2 min-h-[40px] text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  <option value="auto">{t.goals.autoModeLabel}</option>
                  <option value="manual">{t.goals.manualModeLabel}</option>
                </select>
              </div>

              {formState.progress_mode === 'manual' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                    <span>{t.goals.manualProgressLabel}</span>
                    <span className="font-mono">{formState.progress_percent}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={formState.progress_percent}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        progress_percent: Number(e.target.value),
                      }))
                    }
                    className="w-full accent-blue-600"
                  />
                </div>
              )}

              {linkOptions.savingsGoals.length > 0 && (
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.goals.linkedSavingsGoalLabel}
                  </label>
                  <select
                    value={formState.linked_savings_goal_id}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        linked_savings_goal_id: e.target.value,
                      }))
                    }
                    className="w-full px-3 py-2 min-h-[40px] text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">{t.goals.noSavingsGoalLink}</option>
                    {linkOptions.savingsGoals.map((sg) => (
                      <option key={sg.id} value={sg.id}>
                        {sg.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving || !formState.title.trim()}
                  className="px-4 py-2 min-h-[40px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? t.goals.savingBtn : t.goals.saveGoalBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmState && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4 shadow-xl">
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              {confirmState.goal.title}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {confirmState.type === 'delete'
                ? t.goals.confirmDeleteGoal
                : t.goals.confirmArchiveGoal}
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={confirmPending}
                onClick={() => setConfirmState(null)}
                className="px-3.5 py-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={confirmPending}
                onClick={handleConfirmAction}
                className={cn(
                  'px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50',
                  confirmState.type === 'delete'
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500'
                )}
              >
                {confirmState.type === 'delete' ? t.goals.deleteBtn : t.goals.archiveBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
