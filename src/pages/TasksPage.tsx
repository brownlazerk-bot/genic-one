import {
  Archive,
  Calendar,
  Check,
  CheckCircle2,
  Edit3,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  archiveTask,
  completeTask,
  createTask,
  deleteTask,
  fetchTasks,
  updateTask,
} from '../services/productivityService';
import type {
  RecurrenceRule,
  TaskBucket,
  TaskCounts,
  TaskPriority,
  UserTask,
} from '../types/productivity';
import { cn } from '../utilities/cn';
import {
  formatDateTimeInTimezone,
  getSafeTimezone,
  isoToLocalInputs,
  zonedDateTimeToUtcIso,
} from '../utilities/productivityTime';

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  low: 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  medium:
    'border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300',
  high: 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
  urgent:
    'border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300',
};

export function TasksPage() {
  const { session, profile } = useAuth();
  const { t } = useLanguage();
  const timezone = getSafeTimezone(profile?.timezone);

  const [tasks, setTasks] = useState<UserTask[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [counts, setCounts] = useState<TaskCounts>({
    pending: 0,
    overdue: 0,
    today: 0,
    upcoming: 0,
    completed: 0,
    archived: 0,
  });

  const [bucket, setBucket] = useState<TaskBucket>('all');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<UserTask | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formPriority, setFormPriority] = useState<TaskPriority>('medium');
  const [formCategory, setFormCategory] = useState('General');
  const [formDueDate, setFormDueDate] = useState('');
  const [formDueTime, setFormDueTime] = useState('');
  const [formRecurrence, setFormRecurrence] = useState<RecurrenceRule>('none');
  const [formReminderOffset, setFormReminderOffset] = useState<string>('none');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmDeleteTask, setConfirmDeleteTask] = useState<UserTask | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadTasks = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchTasks(session.access_token, {
        bucket,
        priority: priorityFilter,
        category: categoryFilter,
        search: searchQuery,
        date: dateFilter || undefined,
      });
      setTasks(data.tasks);
      setCategories(data.categories);
      setCounts(data.counts);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.tasks.loadingError);
    } finally {
      setLoading(false);
    }
  }, [
    session?.access_token,
    bucket,
    priorityFilter,
    categoryFilter,
    searchQuery,
    dateFilter,
    t.tasks.loadingError,
  ]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadTasks();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [loadTasks]);

  const openCreateModal = () => {
    setEditingTask(null);
    setFormTitle('');
    setFormDesc('');
    setFormPriority('medium');
    setFormCategory('General');
    setFormDueDate('');
    setFormDueTime('');
    setFormRecurrence('none');
    setFormReminderOffset('none');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (task: UserTask) => {
    setEditingTask(task);
    setFormTitle(task.title);
    setFormDesc(task.description);
    setFormPriority(task.priority);
    setFormCategory(task.category || 'General');
    const local = isoToLocalInputs(task.due_at, timezone);
    setFormDueDate(local.date);
    setFormDueTime(task.due_has_time ? local.time : '');
    setFormRecurrence(task.recurrence_rule);
    setFormReminderOffset('none');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!session?.access_token) return;
    if (!formTitle.trim()) {
      setFormError(t.tasks.saveError);
      return;
    }

    let dueAtIso: string | null = null;
    const hasTime = Boolean(formDueDate && formDueTime);
    if (formDueDate) {
      dueAtIso = zonedDateTimeToUtcIso(
        formDueDate,
        formDueTime || '23:59',
        timezone
      );
      if (!dueAtIso) {
        setFormError(t.tasks.saveError);
        return;
      }
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editingTask) {
        await updateTask(session.access_token, editingTask.id, {
          title: formTitle.trim(),
          description: formDesc.trim(),
          priority: formPriority,
          category: formCategory.trim() || 'General',
          due_at: dueAtIso,
          due_has_time: hasTime,
          recurrence_rule: formRecurrence,
        });
      } else {
        const reminderMinutes =
          dueAtIso && formReminderOffset !== 'none'
            ? Number(formReminderOffset)
            : null;
        await createTask(session.access_token, {
          title: formTitle.trim(),
          description: formDesc.trim(),
          priority: formPriority,
          category: formCategory.trim() || 'General',
          due_at: dueAtIso,
          due_has_time: hasTime,
          recurrence_rule: formRecurrence,
          reminder_minutes_before: reminderMinutes,
        });
      }
      setModalOpen(false);
      await loadTasks();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t.tasks.saveError);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleComplete = async (task: UserTask) => {
    if (!session?.access_token) return;
    setNoticeMsg(null);
    try {
      if (task.status === 'completed') {
        await updateTask(session.access_token, task.id, { status: 'pending' });
      } else {
        const result = await completeTask(session.access_token, task.id);
        if (result.nextRecurringTask) {
          setNoticeMsg(t.tasks.recurringNextNotice);
        }
      }
      await loadTasks();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.tasks.saveError);
    }
  };

  const handleArchive = async (task: UserTask) => {
    if (!session?.access_token) return;
    try {
      await archiveTask(session.access_token, task.id);
      await loadTasks();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.tasks.saveError);
    }
  };

  const handleConfirmDelete = async () => {
    if (!session?.access_token || !confirmDeleteTask) return;
    setDeleting(true);
    try {
      await deleteTask(session.access_token, confirmDeleteTask.id);
      setConfirmDeleteTask(null);
      await loadTasks();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.tasks.saveError);
      setConfirmDeleteTask(null);
    } finally {
      setDeleting(false);
    }
  };

  const priorityLabel = (p: TaskPriority) => {
    if (p === 'low') return t.tasks.priorityLow;
    if (p === 'high') return t.tasks.priorityHigh;
    if (p === 'urgent') return t.tasks.priorityUrgent;
    return t.tasks.priorityMedium;
  };

  const recurrenceLabel = (r: RecurrenceRule) => {
    if (r === 'daily') return t.tasks.recurrenceDaily;
    if (r === 'weekly') return t.tasks.recurrenceWeekly;
    if (r === 'monthly') return t.tasks.recurrenceMonthly;
    return t.tasks.recurrenceNone;
  };

  const bucketTabs: Array<{ id: TaskBucket; label: string; count: number }> = [
    { id: 'all', label: t.tasks.viewAll, count: counts.pending },
    { id: 'today', label: t.tasks.viewToday, count: counts.today },
    { id: 'upcoming', label: t.tasks.viewUpcoming, count: counts.upcoming },
    { id: 'overdue', label: t.tasks.viewOverdue, count: counts.overdue },
    { id: 'completed', label: t.tasks.viewCompleted, count: counts.completed },
    { id: 'archived', label: t.tasks.viewArchived, count: counts.archived },
  ];

  const displayedTasks =
    bucket === 'all'
      ? tasks.filter((item) => item.status === 'pending')
      : tasks;

  return (
    <DashboardLayout pageTitle={t.tasks.pageTitle}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              GENIC <span aria-hidden="true">·</span> {t.tasks.phaseLabel}
            </p>
            <h2 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
              {t.tasks.pageTitle}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t.tasks.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t.tasks.addTask}</span>
          </button>
        </div>

        {/* View Tabs */}
        <div className="flex flex-wrap gap-2">
          {bucketTabs.map((tab) => {
            const active = bucket === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBucket(tab.id)}
                className={cn(
                  'inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-medium border transition-colors cursor-pointer',
                  active
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600/20 dark:text-blue-300 dark:border-blue-500/40'
                    : 'bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                )}
              >
                <span>{tab.label}</span>
                <span className="text-[11px] font-mono tabular-nums opacity-80">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Filters */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.tasks.searchPlaceholder}
              className="w-full pl-9 pr-3 py-2 min-h-[40px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | 'all')}
            aria-label={t.tasks.priorityLabel}
            className="w-full px-3 py-2 min-h-[40px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <option value="all">{t.tasks.allPriorities}</option>
            <option value="urgent">{t.tasks.priorityUrgent}</option>
            <option value="high">{t.tasks.priorityHigh}</option>
            <option value="medium">{t.tasks.priorityMedium}</option>
            <option value="low">{t.tasks.priorityLow}</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label={t.tasks.categoryLabel}
            className="w-full px-3 py-2 min-h-[40px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <option value="all">{t.tasks.allCategories}</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label={t.tasks.dueDateLabel}
              className="flex-1 px-3 py-2 min-h-[40px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                aria-label={t.common.cancel}
                className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {noticeMsg && (
          <div className="p-3.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200">
            {noticeMsg}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
          >
            {errorMsg}
          </div>
        )}

        {/* Task List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-20 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse"
              />
            ))}
          </div>
        ) : displayedTasks.length === 0 ? (
          <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center space-y-2">
            <CheckCircle2 className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.tasks.emptyTitle}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t.tasks.emptyDesc}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {displayedTasks.map((task) => {
              const isOverdue =
                task.status === 'pending' &&
                Boolean(task.due_at) &&
                Date.parse(task.due_at!) < Date.now();
              return (
                <article
                  key={task.id}
                  className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => handleToggleComplete(task)}
                      aria-label={
                        task.status === 'completed'
                          ? t.tasks.reopenTask
                          : t.tasks.completeTask
                      }
                      className={cn(
                        'mt-0.5 w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer',
                        task.status === 'completed'
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 hover:border-blue-500'
                      )}
                    >
                      {task.status === 'completed' && <Check className="w-3.5 h-3.5" />}
                    </button>

                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3
                          className={cn(
                            'text-sm font-semibold text-slate-900 dark:text-slate-100',
                            task.status === 'completed' && 'line-through opacity-60'
                          )}
                        >
                          {task.title}
                        </h3>
                        <span
                          className={cn(
                            'px-2 py-0.5 text-[11px] font-medium rounded-md border',
                            PRIORITY_STYLES[task.priority]
                          )}
                        >
                          {priorityLabel(task.priority)}
                        </span>
                        <span className="px-2 py-0.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                          {task.category}
                        </span>
                        {isOverdue && (
                          <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-red-600 text-white">
                            {t.tasks.overdueBadge}
                          </span>
                        )}
                      </div>

                      {task.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                          {task.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400 pt-0.5">
                        {task.due_at && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>
                              {formatDateTimeInTimezone(task.due_at, timezone, {
                                includeTime: task.due_has_time,
                              })}
                            </span>
                          </span>
                        )}
                        {task.recurrence_rule !== 'none' && (
                          <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400">
                            <Repeat className="w-3.5 h-3.5" />
                            <span>{recurrenceLabel(task.recurrence_rule)}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-start">
                    <button
                      type="button"
                      onClick={() => openEditModal(task)}
                      aria-label={t.tasks.editTask}
                      className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    {task.status === 'completed' ? (
                      <button
                        type="button"
                        onClick={() => handleToggleComplete(task)}
                        aria-label={t.tasks.reopenTask}
                        className="p-2 rounded-lg text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    ) : null}
                    {task.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() => handleArchive(task)}
                        aria-label={t.tasks.archiveTask}
                        className="p-2 rounded-lg text-slate-500 hover:text-amber-700 dark:text-slate-400 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteTask(task)}
                      aria-label={t.tasks.deleteTask}
                      className="p-2 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                {editingTask ? t.tasks.editTask : t.tasks.addTask}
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

            <form onSubmit={handleSaveTask} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.tasks.titleLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={t.tasks.titlePlaceholder}
                  className="w-full px-3.5 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.tasks.descriptionLabel}
                </label>
                <textarea
                  rows={3}
                  maxLength={4000}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder={t.tasks.descriptionPlaceholder}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.tasks.priorityLabel}
                  </label>
                  <select
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as TaskPriority)}
                    className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="low">{t.tasks.priorityLow}</option>
                    <option value="medium">{t.tasks.priorityMedium}</option>
                    <option value="high">{t.tasks.priorityHigh}</option>
                    <option value="urgent">{t.tasks.priorityUrgent}</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.tasks.categoryLabel}
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    placeholder={t.tasks.categoryPlaceholder}
                    className="w-full px-3.5 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.tasks.dueDateLabel}
                  </label>
                  <input
                    type="date"
                    value={formDueDate}
                    onChange={(e) => setFormDueDate(e.target.value)}
                    className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.tasks.dueTimeLabel}
                  </label>
                  <input
                    type="time"
                    value={formDueTime}
                    disabled={!formDueDate}
                    onChange={(e) => setFormDueTime(e.target.value)}
                    className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.tasks.recurrenceLabel}
                  </label>
                  <select
                    value={formRecurrence}
                    onChange={(e) => setFormRecurrence(e.target.value as RecurrenceRule)}
                    className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="none">{t.tasks.recurrenceNone}</option>
                    <option value="daily">{t.tasks.recurrenceDaily}</option>
                    <option value="weekly">{t.tasks.recurrenceWeekly}</option>
                    <option value="monthly">{t.tasks.recurrenceMonthly}</option>
                  </select>
                </div>

                {!editingTask && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t.tasks.reminderOffsetLabel}
                    </label>
                    <select
                      value={formReminderOffset}
                      disabled={!formDueDate}
                      onChange={(e) => setFormReminderOffset(e.target.value)}
                      className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 disabled:opacity-50"
                    >
                      <option value="none">{t.tasks.noReminderOption}</option>
                      <option value="0">{t.tasks.atDueTime}</option>
                      <option value="15">{t.tasks.mins15Before}</option>
                      <option value="30">{t.tasks.mins30Before}</option>
                      <option value="60">{t.tasks.hour1Before}</option>
                    </select>
                  </div>
                )}
              </div>

              {formError && (
                <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 min-h-[40px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-sm font-semibold cursor-pointer"
                >
                  {saving ? t.common.saving : t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              {t.tasks.confirmDeleteTitle}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t.tasks.confirmDeleteBody} ({confirmDeleteTask.title})
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteTask(null)}
                className="px-4 py-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 min-h-[38px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {deleting ? t.common.loading : t.tasks.confirmDeleteAction}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
