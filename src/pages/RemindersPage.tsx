import {
  AlarmClock,
  Check,
  Clock,
  Edit3,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  completeReminder,
  createReminder,
  deleteReminder,
  fetchReminders,
  snoozeReminder,
  updateReminder,
} from '../services/productivityService';
import type { RecurrenceRule, ReminderStatus, UserReminder } from '../types/productivity';
import { cn } from '../utilities/cn';
import {
  addDaysToYmd,
  formatDateTimeInTimezone,
  getSafeTimezone,
  getTodayYmdInTimezone,
  isoToLocalInputs,
  zonedDateTimeToUtcIso,
} from '../utilities/productivityTime';

const STATUS_BADGE_STYLES: Record<ReminderStatus, string> = {
  pending:
    'border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300',
  snoozed:
    'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
  delivered:
    'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300',
  completed:
    'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400',
};

export function RemindersPage() {
  const { session, profile } = useAuth();
  const { t } = useLanguage();
  const timezone = getSafeTimezone(profile?.timezone);
  const todayYmd = getTodayYmdInTimezone(timezone);

  const [reminders, setReminders] = useState<UserReminder[]>([]);
  const [statusFilter, setStatusFilter] = useState<'active' | ReminderStatus | 'all'>('active');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<UserReminder | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formDate, setFormDate] = useState(todayYmd);
  const [formTime, setFormTime] = useState('09:00');
  const [formRepeat, setFormRepeat] = useState<RecurrenceRule>('none');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<UserReminder | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadReminders = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const apiStatus = statusFilter === 'active' ? 'all' : statusFilter;
      const list = await fetchReminders(session.access_token, apiStatus);
      setReminders(list);
      window.dispatchEvent(new CustomEvent('genic:notifications-updated'));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, statusFilter, t.settings.saveError]);

  useEffect(() => {
    loadReminders();
  }, [loadReminders]);

  const openCreateModal = () => {
    setEditingReminder(null);
    setFormTitle('');
    setFormNotes('');
    setFormDate(todayYmd);
    setFormTime('09:00');
    setFormRepeat('none');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (rem: UserReminder) => {
    setEditingReminder(rem);
    setFormTitle(rem.title);
    setFormNotes(rem.notes);
    const local = isoToLocalInputs(rem.remind_at, timezone);
    setFormDate(local.date || todayYmd);
    setFormTime(local.time || '09:00');
    setFormRepeat(rem.repeat_interval);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveReminder = async (e: FormEvent) => {
    e.preventDefault();
    if (!session?.access_token || !formTitle.trim() || !formDate || !formTime) {
      setFormError(t.settings.saveError);
      return;
    }

    const remindIso = zonedDateTimeToUtcIso(formDate, formTime, timezone);
    if (!remindIso) {
      setFormError(t.settings.saveError);
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editingReminder) {
        await updateReminder(session.access_token, editingReminder.id, {
          title: formTitle.trim(),
          notes: formNotes.trim(),
          remind_at: remindIso,
          timezone,
          repeat_interval: formRepeat,
        });
      } else {
        await createReminder(session.access_token, {
          title: formTitle.trim(),
          notes: formNotes.trim(),
          remind_at: remindIso,
          timezone,
          repeat_interval: formRepeat,
        });
      }
      setModalOpen(false);
      await loadReminders();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSaving(false);
    }
  };

  const handleSnoozeMinutes = async (remId: string, minutes: number) => {
    if (!session?.access_token) return;
    try {
      await snoozeReminder(session.access_token, remId, { minutes });
      await loadReminders();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    }
  };

  const handleSnoozeTomorrowMorning = async (remId: string) => {
    if (!session?.access_token) return;
    const tomorrowYmd = addDaysToYmd(todayYmd, 1);
    const tomorrowIso = zonedDateTimeToUtcIso(tomorrowYmd, '09:00', timezone);
    if (!tomorrowIso) return;
    try {
      await snoozeReminder(session.access_token, remId, { until: tomorrowIso });
      await loadReminders();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    }
  };

  const handleComplete = async (remId: string) => {
    if (!session?.access_token) return;
    try {
      await completeReminder(session.access_token, remId);
      await loadReminders();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    }
  };

  const handleConfirmDelete = async () => {
    if (!session?.access_token || !confirmDelete) return;
    setDeleting(true);
    try {
      await deleteReminder(session.access_token, confirmDelete.id);
      setConfirmDelete(null);
      await loadReminders();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
      setConfirmDelete(null);
    } finally {
      setDeleting(false);
    }
  };

  const visibleReminders =
    statusFilter === 'active'
      ? reminders.filter((r) => r.status === 'pending' || r.status === 'snoozed')
      : reminders;

  const statusLabel = (s: ReminderStatus) => {
    if (s === 'snoozed') return t.reminders.statusSnoozed;
    if (s === 'delivered') return t.reminders.statusDelivered;
    if (s === 'completed') return t.reminders.statusCompleted;
    return t.reminders.statusPending;
  };

  const repeatLabel = (r: RecurrenceRule) => {
    if (r === 'daily') return t.reminders.repeatDaily;
    if (r === 'weekly') return t.reminders.repeatWeekly;
    if (r === 'monthly') return t.reminders.repeatMonthly;
    return t.reminders.repeatNone;
  };

  const filterTabs: Array<{ id: 'active' | ReminderStatus | 'all'; label: string }> = [
    { id: 'active', label: t.reminders.filterActive },
    { id: 'snoozed', label: t.reminders.filterSnoozed },
    { id: 'delivered', label: t.reminders.filterDelivered },
    { id: 'completed', label: t.reminders.filterCompleted },
    { id: 'all', label: t.reminders.filterAll },
  ];

  return (
    <DashboardLayout pageTitle={t.reminders.pageTitle}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              GENIC <span aria-hidden="true">·</span> {t.reminders.phaseLabel}
            </p>
            <h2 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
              {t.reminders.pageTitle}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t.reminders.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-sm font-semibold transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t.reminders.addReminder}</span>
          </button>
        </div>

        {/* Natural-Language Assistant Tip */}
        <div className="p-4 rounded-xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-950/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-200">
            <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <span>{t.reminders.naturalLanguageHint}</span>
          </div>
          <Link
            to="/app/assistant"
            className="text-xs font-semibold text-blue-700 dark:text-blue-300 hover:underline shrink-0"
          >
            {t.nav.assistant}
          </Link>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={cn(
                'px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-medium border transition-colors cursor-pointer',
                statusFilter === tab.id
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600/20 dark:text-blue-300 dark:border-blue-500/40'
                  : 'bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
          >
            {errorMsg}
          </div>
        )}

        {/* List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-20 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse"
              />
            ))}
          </div>
        ) : visibleReminders.length === 0 ? (
          <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center space-y-2">
            <AlarmClock className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.reminders.emptyTitle}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t.reminders.emptyDesc}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleReminders.map((rem) => {
              const effectiveIso =
                rem.status === 'snoozed' && rem.snoozed_until
                  ? rem.snoozed_until
                  : rem.remind_at;
              return (
                <article
                  key={rem.id}
                  className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3
                          className={cn(
                            'text-sm font-semibold text-slate-900 dark:text-slate-100',
                            rem.status === 'completed' && 'line-through opacity-60'
                          )}
                        >
                          {rem.title}
                        </h3>
                        <span
                          className={cn(
                            'px-2 py-0.5 text-[11px] font-medium rounded-md border',
                            STATUS_BADGE_STYLES[rem.status]
                          )}
                        >
                          {statusLabel(rem.status)}
                        </span>
                        {rem.repeat_interval !== 'none' && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-blue-700 dark:text-blue-400">
                            <Repeat className="w-3 h-3" />
                            <span>{repeatLabel(rem.repeat_interval)}</span>
                          </span>
                        )}
                      </div>

                      {rem.notes && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {rem.notes}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{formatDateTimeInTimezone(effectiveIso, timezone)}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(rem)}
                        aria-label={t.reminders.editReminder}
                        className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(rem)}
                        aria-label={t.reminders.deleteReminder}
                        className="p-2 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {rem.status !== 'completed' && (
                    <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSnoozeMinutes(rem.id, 15)}
                        className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {t.reminders.snooze15m}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSnoozeMinutes(rem.id, 60)}
                        className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {t.reminders.snooze1h}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSnoozeTomorrowMorning(rem.id)}
                        className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {t.reminders.snoozeTomorrow}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleComplete(rem.id)}
                        className="ml-auto inline-flex items-center gap-1 px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{t.reminders.markCompleted}</span>
                      </button>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                {editingReminder ? t.reminders.editReminder : t.reminders.addReminder}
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

            <form onSubmit={handleSaveReminder} className="p-6 space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.reminders.titleLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={t.reminders.titlePlaceholder}
                  className="w-full px-3.5 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.reminders.notesLabel}
                </label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder={t.reminders.notesPlaceholder}
                  className="w-full px-3.5 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.reminders.dateLabel}
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.reminders.timeLabel}
                  </label>
                  <input
                    type="time"
                    required
                    value={formTime}
                    onChange={(e) => setFormTime(e.target.value)}
                    className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.reminders.repeatLabel}
                </label>
                <select
                  value={formRepeat}
                  onChange={(e) => setFormRepeat(e.target.value as RecurrenceRule)}
                  className="w-full px-3 py-2 min-h-[42px] text-sm rounded-lg bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700"
                >
                  <option value="none">{t.reminders.repeatNone}</option>
                  <option value="daily">{t.reminders.repeatDaily}</option>
                  <option value="weekly">{t.reminders.repeatWeekly}</option>
                  <option value="monthly">{t.reminders.repeatMonthly}</option>
                </select>
              </div>

              {formError && (
                <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>
              )}

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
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
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              {t.reminders.confirmDeleteTitle}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t.reminders.confirmDeleteBody} ({confirmDelete.title})
            </p>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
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
                {deleting ? t.common.loading : t.reminders.confirmDeleteAction}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
