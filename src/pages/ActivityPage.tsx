import {
  Activity,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  deleteActivityLog,
  fetchActivityLogs,
  GoalsActivityApiError,
  purgeActivityLogs,
  updateActivityPreferences,
} from '../services/goalsActivityService';
import {
  ACTIVITY_MODULES,
  RETENTION_DAY_OPTIONS,
  type ActivityLog,
  type ActivityModule,
  type ActivityPreferences,
  type ActivitySummary,
} from '../types/goalsActivity';
import { cn } from '../utilities/cn';

export function ActivityPage() {
  const { session } = useAuth();
  const { t, language } = useLanguage();

  const [items, setItems] = useState<ActivityLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [summary, setSummary] = useState<ActivitySummary>({
    windowDays: 30,
    totalEvents: 0,
    byModule: [],
    byEventType: [],
    recentHighlights: [],
  });
  const [prefs, setPrefs] = useState<ActivityPreferences | null>(null);
  const [draftLoggingEnabled, setDraftLoggingEnabled] = useState(true);
  const [draftRetentionDays, setDraftRetentionDays] = useState(90);
  const [draftExcluded, setDraftExcluded] = useState<ActivityModule[]>([]);

  const [moduleFilter, setModuleFilter] = useState<ActivityModule | ''>('');
  const [eventTypeFilter, setEventTypeFilter] = useState('');
  const [fromFilter, setFromFilter] = useState('');
  const [toFilter, setToFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [confirmPurgeMode, setConfirmPurgeMode] = useState<'expired' | 'all' | null>(null);
  const [purging, setPurging] = useState(false);

  const moduleLabels: Record<ActivityModule, string> = {
    assistant: t.activity.modAssistant,
    memory: t.activity.modMemory,
    tasks: t.activity.modTasks,
    calendar: t.activity.modCalendar,
    reminders: t.activity.modReminders,
    notifications: t.activity.modNotifications,
    finance: t.activity.modFinance,
    savings_goals: t.activity.modSavingsGoals,
    music: t.activity.modMusic,
    browser: t.activity.modBrowser,
    goals: t.activity.modGoals,
  };

  const loadData = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchActivityLogs(session.access_token, {
        module: moduleFilter,
        eventType: eventTypeFilter,
        from: fromFilter,
        to: toFilter,
        page,
        limit: 25,
      });
      setItems(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
      setSummary(data.summary);
      setPrefs(data.preferences);
      setDraftLoggingEnabled(data.preferences.logging_enabled);
      setDraftRetentionDays(data.preferences.retention_days);
      setDraftExcluded(data.preferences.excluded_modules || []);
      setMigrationRequired(false);
    } catch (err) {
      if (err instanceof GoalsActivityApiError && err.code === 'MIGRATION_REQUIRED') {
        setMigrationRequired(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load activity log.');
      }
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, moduleFilter, eventTypeFilter, fromFilter, toFilter, page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onUpdated = () => loadData();
    window.addEventListener('genic:activity-updated', onUpdated);
    return () => window.removeEventListener('genic:activity-updated', onUpdated);
  }, [loadData]);

  const handleToggleExcluded = (mod: ActivityModule) => {
    setDraftExcluded((prev) =>
      prev.includes(mod) ? prev.filter((m) => m !== mod) : [...prev, mod]
    );
  };

  const handleSavePrefs = async () => {
    if (!session?.access_token) return;
    setSavingPrefs(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const updated = await updateActivityPreferences(session.access_token, {
        logging_enabled: draftLoggingEnabled,
        retention_days: draftRetentionDays,
        excluded_modules: draftExcluded,
      });
      setPrefs(updated);
      setNoticeMsg(t.activity.prefsSavedMsg);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    if (!session?.access_token) return;
    setErrorMsg(null);
    try {
      await deleteActivityLog(session.access_token, id);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete entry.');
    }
  };

  const handleConfirmPurge = async () => {
    if (!session?.access_token || !confirmPurgeMode) return;
    setPurging(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await purgeActivityLogs(session.access_token, { mode: confirmPurgeMode });
      setConfirmPurgeMode(null);
      setNoticeMsg(`${t.activity.purgedPrefix} ${res.deletedCount} ${t.activity.purgedSuffix}`);
      setPage(1);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to purge records.');
    } finally {
      setPurging(false);
    }
  };

  const clearFilters = () => {
    setModuleFilter('');
    setEventTypeFilter('');
    setFromFilter('');
    setToFilter('');
    setPage(1);
  };

  const topModule = summary.byModule[0];
  const maxModCount = topModule?.count || 1;

  const formatTimestamp = (iso: string) => {
    try {
      return new Intl.DateTimeFormat(language, {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <DashboardLayout pageTitle={t.activity.pageTitle}>
      <div className="space-y-6">
        {/* Header */}
        <section className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-400">
              <Activity className="w-4 h-4 shrink-0" />
              <span>{t.activity.phaseLabel}</span>
            </div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
              {t.activity.pageTitle}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              {t.activity.subtitle}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to={`/app/assistant?prompt=${encodeURIComponent(t.activity.aiPromptDefault)}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{t.activity.askAiBtn}</span>
            </Link>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
              <span>{t.activity.refreshBtn}</span>
            </button>
          </div>
        </section>

        {/* Migration Banner */}
        {migrationRequired && (
          <div className="p-5 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                {t.activity.migrationRequiredTitle}
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                {t.activity.migrationRequiredBody}
              </p>
            </div>
          </div>
        )}

        {/* Error / Notice Banners */}
        {errorMsg && (
          <div
            role="alert"
            className="p-4 rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300"
          >
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {noticeMsg && (
          <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-300">
            <span>{noticeMsg}</span>
            <button type="button" onClick={() => setNoticeMsg(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Summary Cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.activity.summaryTotal30d}</p>
            <p className="font-display text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
              {loading ? '—' : summary.totalEvents}
            </p>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.activity.summaryTopModule}</p>
            <p className="font-display text-lg font-semibold text-slate-950 dark:text-white truncate">
              {loading
                ? '—'
                : topModule
                  ? moduleLabels[topModule.module as ActivityModule] || topModule.module
                  : t.activity.noneYet}
            </p>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.activity.summaryLoggingState}</p>
            <p
              className={cn(
                'font-display text-lg font-semibold',
                prefs?.logging_enabled === false
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              )}
            >
              {loading
                ? '—'
                : prefs?.logging_enabled === false
                  ? t.activity.loggingOff
                  : t.activity.loggingOn}
            </p>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1.5">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.activity.summaryRetention}</p>
            <p className="font-display text-lg font-semibold tabular-nums text-slate-950 dark:text-white">
              {loading ? '—' : `${prefs?.retention_days ?? 90} ${t.activity.daysUnit}`}
            </p>
          </div>
        </section>

        {/* Breakdown + Privacy Controls */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Module Breakdown */}
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.activity.breakdownTitle}
            </h3>
            {summary.byModule.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.activity.noBreakdown}
              </p>
            ) : (
              <div className="space-y-2.5">
                {summary.byModule.map((row) => (
                  <div key={row.module} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {moduleLabels[row.module as ActivityModule] || row.module}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {row.count}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                        style={{ width: `${Math.max(4, Math.round((row.count / maxModCount) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Privacy & Retention Controls */}
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.activity.privacyTitle}
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t.activity.privacyDesc}
            </p>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={draftLoggingEnabled}
                onChange={(e) => setDraftLoggingEnabled(e.target.checked)}
                className="mt-0.5 rounded accent-blue-600"
              />
              <span className="text-xs">
                <span className="block font-medium text-slate-900 dark:text-slate-100">
                  {t.activity.loggingToggleLabel}
                </span>
                <span className="block text-slate-500 dark:text-slate-400">
                  {t.activity.loggingToggleDesc}
                </span>
              </span>
            </label>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.activity.retentionLabel}
              </label>
              <select
                value={draftRetentionDays}
                onChange={(e) => setDraftRetentionDays(Number(e.target.value))}
                className="w-full px-3 py-2 min-h-[38px] text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {RETENTION_DAY_OPTIONS.map((days) => (
                  <option key={days} value={days}>
                    {days} {t.activity.daysUnit}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.activity.excludedModulesLabel}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {ACTIVITY_MODULES.map((mod) => (
                  <label
                    key={mod}
                    className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={draftExcluded.includes(mod)}
                      onChange={() => handleToggleExcluded(mod)}
                      className="rounded accent-blue-600"
                    />
                    <span className="truncate">{moduleLabels[mod]}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={savingPrefs || migrationRequired}
                onClick={handleSavePrefs}
                className="px-3.5 py-2 min-h-[36px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {t.activity.savePrefsBtn}
              </button>
              <button
                type="button"
                disabled={migrationRequired}
                onClick={() => setConfirmPurgeMode('expired')}
                className="px-3 py-2 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                {t.activity.purgeExpiredBtn}
              </button>
              <button
                type="button"
                disabled={migrationRequired}
                onClick={() => setConfirmPurgeMode('all')}
                className="px-3 py-2 min-h-[36px] rounded-lg border border-red-200 dark:border-red-500/30 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-50"
              >
                {t.activity.purgeAllBtn}
              </button>
            </div>
          </div>
        </section>

        {/* Filters */}
        <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t.activity.filtersTitle}
            </h3>
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
            >
              {t.activity.clearFiltersBtn}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
              value={moduleFilter}
              onChange={(e) => {
                setModuleFilter(e.target.value as ActivityModule | '');
                setPage(1);
              }}
              aria-label={t.activity.filterAllModules}
              className="w-full px-3 py-2 min-h-[38px] text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              <option value="">{t.activity.filterAllModules}</option>
              {ACTIVITY_MODULES.map((mod) => (
                <option key={mod} value={mod}>
                  {moduleLabels[mod]}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={eventTypeFilter}
              onChange={(e) => {
                setEventTypeFilter(e.target.value);
                setPage(1);
              }}
              placeholder={t.activity.filterEventTypePlaceholder}
              className="w-full px-3 py-2 min-h-[38px] text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
            <input
              type="date"
              value={fromFilter}
              onChange={(e) => {
                setFromFilter(e.target.value);
                setPage(1);
              }}
              aria-label={t.activity.filterFromLabel}
              className="w-full px-3 py-2 min-h-[38px] text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
            <input
              type="date"
              value={toFilter}
              onChange={(e) => {
                setToFilter(e.target.value);
                setPage(1);
              }}
              aria-label={t.activity.filterToLabel}
              className="w-full px-3 py-2 min-h-[38px] text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            />
          </div>
        </section>

        {/* Timeline */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.activity.timelineTitle}
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {total} {t.activity.showingCount}
            </span>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
              <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
              <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800 animate-pulse" />
            </div>
          ) : items.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Activity className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.activity.emptyTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                {t.activity.emptyBody}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {items.map((item) => {
                const metaEntries = Object.entries(item.metadata || {}).slice(0, 4);
                return (
                  <li
                    key={item.id}
                    className="p-4 sm:px-5 flex items-start justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded-md border border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium">
                          {moduleLabels[item.module] || item.module}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {item.event_type}
                        </span>
                        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatTimestamp(item.created_at)}
                        </span>
                      </div>
                      <p className="text-sm text-slate-900 dark:text-slate-100">
                        {item.description}
                      </p>
                      {metaEntries.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {metaEntries.map(([k, v]) => (
                            <span
                              key={k}
                              className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-mono text-slate-600 dark:text-slate-300"
                            >
                              {k}: {String(v)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteEntry(item.id)}
                      aria-label={t.activity.deleteEntryBtn}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{t.activity.prevPageBtn}</span>
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {t.activity.pageOfLabel} {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <span>{t.activity.nextPageBtn}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Purge Confirmation Dialog */}
      {confirmPurgeMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4 shadow-xl">
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              {confirmPurgeMode === 'expired'
                ? t.activity.purgeExpiredBtn
                : t.activity.purgeAllBtn}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {confirmPurgeMode === 'expired'
                ? t.activity.confirmPurgeExpired
                : t.activity.confirmPurgeAll}
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={purging}
                onClick={() => setConfirmPurgeMode(null)}
                className="px-3.5 py-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={purging}
                onClick={handleConfirmPurge}
                className="px-3.5 py-2 min-h-[38px] rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {confirmPurgeMode === 'expired'
                  ? t.activity.purgeExpiredBtn
                  : t.activity.purgeAllBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
