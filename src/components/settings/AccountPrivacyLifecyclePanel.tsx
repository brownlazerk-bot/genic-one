import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Brain,
  Database,
  Download,
  Globe,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useLanguage } from '../../hooks/useLanguage';
import {
  deleteAccountPermanently,
  downloadAccountDataExport,
  fetchAccountPrivacySummary,
  type AccountPrivacySummary,
} from '../../services/accountPrivacyService';

export function AccountPrivacyLifecyclePanel() {
  const { user, session, signOut } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const [summary, setSummary] = useState<AccountPrivacySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState('');
  const [confirmKeyword, setConfirmKeyword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    try {
      const data = await fetchAccountPrivacySummary(session.access_token);
      setSummary(data);
    } catch {
      // Non-blocking: export and delete buttons remain usable
    } finally {
      setLoading(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleExport = async () => {
    if (!session?.access_token) return;
    setFeedback(null);
    setExporting(true);
    try {
      const res = await downloadAccountDataExport(session.access_token);
      setFeedback({
        type: 'success',
        text: `${t.privacyLifecycle.exportSuccessPrefix} ${res.filename}`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t.privacyLifecycle.exportError,
      });
    } finally {
      setExporting(false);
    }
  };

  const openDeleteDialog = () => {
    setConfirmEmail('');
    setConfirmKeyword('');
    setDeleteError(null);
    setShowDeleteModal(true);
  };

  const closeDeleteDialog = () => {
    if (deleting) return;
    setShowDeleteModal(false);
    setDeleteError(null);
  };

  const handleConfirmDelete = async (e: FormEvent) => {
    e.preventDefault();
    if (!session?.access_token) return;
    setDeleteError(null);

    if (confirmKeyword.trim() !== 'DELETE') {
      setDeleteError(t.privacyLifecycle.deleteKeywordError);
      return;
    }

    if (user?.email && confirmEmail.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
      setDeleteError(t.privacyLifecycle.deleteEmailError);
      return;
    }

    setDeleting(true);
    try {
      await deleteAccountPermanently(session.access_token, {
        confirmation: confirmKeyword.trim(),
        email: confirmEmail.trim(),
      });
      setShowDeleteModal(false);
      await signOut();
      navigate('/', { replace: true });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : t.privacyLifecycle.deleteError);
      setDeleting(false);
    }
  };

  const emailMatches =
    !user?.email || confirmEmail.trim().toLowerCase() === user.email.trim().toLowerCase();
  const canConfirmDelete = confirmKeyword.trim() === 'DELETE' && emailMatches && !deleting;

  const stats = summary
    ? [
        { label: t.privacyLifecycle.statTotal, value: summary.counts.totalRecords },
        {
          label: t.privacyLifecycle.statConversations,
          value: summary.counts.conversations + summary.counts.messages,
        },
        { label: t.privacyLifecycle.statMemories, value: summary.counts.memories },
        {
          label: t.privacyLifecycle.statProductivity,
          value:
            summary.counts.tasks +
            summary.counts.calendarEvents +
            summary.counts.reminders +
            summary.counts.notifications,
        },
        {
          label: t.privacyLifecycle.statFinance,
          value:
            summary.counts.financeTransactions +
            summary.counts.financeBudgets +
            summary.counts.savingsGoals +
            summary.counts.debts,
        },
        {
          label: t.privacyLifecycle.statGoalsActivity,
          value: summary.counts.goals + summary.counts.activityLogs,
        },
      ]
    : [];

  return (
    <section
      aria-labelledby="privacy-lifecycle-heading"
      className="p-6 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-6"
    >
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 shrink-0">
          <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400" />
        </div>
        <div className="space-y-1">
          <h3
            id="privacy-lifecycle-heading"
            className="font-display text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            {t.privacyLifecycle.sectionTitle}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.privacyLifecycle.sectionDesc}
          </p>
        </div>
      </div>

      {/* Live Personal Data Overview */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-slate-500 dark:text-slate-400" />
          <h4 className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {t.privacyLifecycle.dataOverviewTitle}
          </h4>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.common.loading}</p>
        ) : summary ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {stats.map((item) => (
              <div
                key={item.label}
                className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60"
              >
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{item.label}</p>
                <p className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {item.value.toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.privacyLifecycle.summaryUnavailable}
          </p>
        )}
      </div>

      {/* Quick Links to Dedicated Privacy Controls */}
      <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-b border-slate-200 dark:border-slate-800">
        <Link
          to="/app/memory"
          className="flex items-center justify-between gap-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-900/40 -mx-2 px-2 rounded-lg transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Brain className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {t.privacyLifecycle.linkMemoryTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {summary?.controls.memoryEnabled === false
                  ? t.privacyLifecycle.statusDisabled
                  : t.privacyLifecycle.linkMemoryDesc}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </Link>

        <Link
          to="/app/notifications"
          className="flex items-center justify-between gap-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-900/40 -mx-2 px-2 rounded-lg transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Bell className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {t.privacyLifecycle.linkNotificationsTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.privacyLifecycle.linkNotificationsDesc}
                {summary ? ` (${summary.controls.activePushDevices})` : ''}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </Link>

        <Link
          to="/app/browser"
          className="flex items-center justify-between gap-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-900/40 -mx-2 px-2 rounded-lg transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Globe className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {t.privacyLifecycle.linkBrowserTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {summary?.controls.browserExtensionEnabled === false
                  ? t.privacyLifecycle.statusDisabled
                  : t.privacyLifecycle.linkBrowserDesc}
                {summary ? ` (${summary.controls.activeBrowserDevices})` : ''}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </Link>

        <Link
          to="/app/activity"
          className="flex items-center justify-between gap-4 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-900/40 -mx-2 px-2 rounded-lg transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Activity className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                {t.privacyLifecycle.linkActivityTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {summary?.controls.activityLoggingEnabled === false
                  ? t.privacyLifecycle.statusDisabled
                  : t.privacyLifecycle.linkActivityDesc}
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
        </Link>
      </div>

      {/* Data Retention Summary */}
      <div className="space-y-2.5 p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40">
        <h4 className="text-sm font-medium text-slate-900 dark:text-slate-100">
          {t.privacyLifecycle.retentionTitle}
        </h4>
        <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
          <li>{t.privacyLifecycle.retentionItem1}</li>
          <li>{t.privacyLifecycle.retentionItem2}</li>
          <li>{t.privacyLifecycle.retentionItem3}</li>
          <li>{t.privacyLifecycle.retentionItem4}</li>
        </ul>
      </div>

      {/* Export Personal Data */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
        <div className="space-y-1">
          <h4 className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {t.privacyLifecycle.exportTitle}
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.privacyLifecycle.exportDesc}
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>
            {exporting ? t.privacyLifecycle.exporting : t.privacyLifecycle.exportButton}
          </span>
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={
            feedback.type === 'error'
              ? 'p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300'
              : 'p-3.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200'
          }
        >
          {feedback.text}
        </div>
      )}

      {/* Permanent Account Deletion */}
      <div className="p-5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <h4 className="text-sm font-semibold text-red-800 dark:text-red-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{t.privacyLifecycle.deleteTitle}</span>
            </h4>
            <p className="text-xs text-red-700/90 dark:text-red-300/90">
              {t.privacyLifecycle.deleteDesc}
            </p>
            {summary && !summary.capabilities.accountDeletionAvailable && (
              <p className="text-xs font-medium text-amber-800 dark:text-amber-300 pt-1">
                {t.privacyLifecycle.deleteUnavailableHint}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={openDeleteDialog}
            disabled={summary !== null && !summary.capabilities.accountDeletionAvailable}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-red-400 dark:border-red-500/60 text-red-700 dark:text-red-200 hover:bg-red-100 dark:hover:bg-red-950/60 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>{t.privacyLifecycle.deleteButton}</span>
          </button>
        </div>
      </div>

      {/* Explicit Confirmation Modal */}
      {showDeleteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
        >
          <form
            onSubmit={handleConfirmDelete}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h3
                  id="delete-account-modal-title"
                  className="font-display text-lg font-semibold text-red-700 dark:text-red-300"
                >
                  {t.privacyLifecycle.modalTitle}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {t.privacyLifecycle.modalWarning}
                </p>
              </div>
              <button
                type="button"
                onClick={closeDeleteDialog}
                disabled={deleting}
                aria-label={t.common.close}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
              <li>{t.privacyLifecycle.modalImpact1}</li>
              <li>{t.privacyLifecycle.modalImpact2}</li>
              <li>{t.privacyLifecycle.modalImpact3}</li>
            </ul>

            {user?.email && (
              <div className="space-y-1.5">
                <label
                  htmlFor="delete-confirm-email"
                  className="block text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  {t.privacyLifecycle.confirmEmailLabel}{' '}
                  <span className="font-semibold text-slate-950 dark:text-white">
                    {user.email}
                  </span>
                </label>
                <input
                  id="delete-confirm-email"
                  type="email"
                  required
                  autoComplete="off"
                  value={confirmEmail}
                  onChange={(e) => setConfirmEmail(e.target.value)}
                  placeholder={user.email}
                  className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="delete-confirm-keyword"
                className="block text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                {t.privacyLifecycle.confirmKeywordLabel}
              </label>
              <input
                id="delete-confirm-keyword"
                type="text"
                required
                autoComplete="off"
                value={confirmKeyword}
                onChange={(e) => setConfirmKeyword(e.target.value)}
                placeholder="DELETE"
                className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
              />
            </div>

            {deleteError && (
              <div
                role="alert"
                className="p-3 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
              >
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={closeDeleteDialog}
                disabled={deleting}
                className="px-4 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={!canConfirmDelete}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-sm font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>
                  {deleting ? t.privacyLifecycle.deleting : t.privacyLifecycle.confirmDeleteButton}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
