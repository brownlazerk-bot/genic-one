import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  KeyRound,
  Laptop,
  Loader2,
  RefreshCw,
  RotateCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  approveBrowserAction,
  BrowserApiClientError,
  cancelBrowserAction,
  createBrowserPairingCode,
  fetchBrowserOverview,
  revokeBrowserConnection,
  sendQuickBrowserCommand,
  updateBrowserPreferences,
} from '../services/browserService';
import type {
  BrowserAction,
  BrowserConnection,
  BrowserOverviewResponse,
  BrowserPreferences,
  PairingCodeResponse,
} from '../types/browser';
import { cn } from '../utilities/cn';

function StatusBadge({
  overview,
  labels,
}: {
  overview: BrowserOverviewResponse | null;
  labels: { online: string; offline: string; paused: string; disconnected: string };
}) {
  if (!overview) return null;
  if (!overview.preferences.extension_enabled) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
        <AlertTriangle className="w-3.5 h-3.5" />
        {labels.paused}
      </span>
    );
  }
  const active = overview.activeConnection;
  if (!active) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
        <Laptop className="w-3.5 h-3.5" />
        {labels.disconnected}
      </span>
    );
  }
  if (active.is_online) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
        {labels.online}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
      <span className="w-2 h-2 rounded-full bg-amber-500" />
      {labels.offline}
    </span>
  );
}

function actionStatusClasses(status: BrowserAction['status']): string {
  switch (status) {
    case 'completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50';
    case 'pending_approval':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50';
    case 'queued':
    case 'dispatched':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/50';
    case 'failed':
    case 'expired':
      return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800/50';
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export function BrowserControlPage() {
  const { session } = useAuth();
  const { t } = useLanguage();

  const [overview, setOverview] = useState<BrowserOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [deviceLabel, setDeviceLabel] = useState('Chrome Desktop');
  const [pairingCode, setPairingCode] = useState<PairingCodeResponse | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  const [quickUrl, setQuickUrl] = useState('');
  const [quickSearch, setQuickSearch] = useState('');
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [sendingCommand, setSendingCommand] = useState(false);

  const [draftPrefs, setDraftPrefs] = useState<BrowserPreferences | null>(null);
  const [blockedDomainsInput, setBlockedDomainsInput] = useState('');
  const [savingPrefs, setSavingPrefs] = useState(false);
  const prefsInitializedRef = useRef(false);

  const showNotice = (msg: string) => {
    setNoticeMsg(msg);
    setErrorMsg(null);
    window.setTimeout(() => {
      setNoticeMsg((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const loadOverview = useCallback(
    async (silent = false) => {
      if (!session?.access_token) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        const data = await fetchBrowserOverview(session.access_token);
        setOverview(data);
        setMigrationRequired(false);
        setErrorMsg(null);
        if (!prefsInitializedRef.current) {
          prefsInitializedRef.current = true;
          setDraftPrefs(data.preferences);
          setBlockedDomainsInput(data.preferences.blocked_domains.join(', '));
        }
      } catch (err) {
        if (err instanceof BrowserApiClientError && err.code === 'MIGRATION_REQUIRED') {
          setMigrationRequired(true);
          setErrorMsg(null);
        } else {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load Browser Control.');
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [session?.access_token]
  );

  useEffect(() => {
    loadOverview(false);
  }, [loadOverview]);

  useEffect(() => {
    const onRefresh = () => {
      loadOverview(true);
    };
    window.addEventListener('genic:browser-actions-updated', onRefresh);
    const intervalId = window.setInterval(() => {
      if (!migrationRequired && document.visibilityState === 'visible') {
        loadOverview(true);
      }
    }, 10000);
    return () => {
      window.removeEventListener('genic:browser-actions-updated', onRefresh);
      window.clearInterval(intervalId);
    };
  }, [loadOverview, migrationRequired]);

  const handleGeneratePairingCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session?.access_token || generatingCode) return;
    setGeneratingCode(true);
    setErrorMsg(null);
    try {
      const code = await createBrowserPairingCode(
        session.access_token,
        deviceLabel.trim() || 'Chrome Desktop'
      );
      setPairingCode(code);
      setCopiedCode(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate pairing code.');
    } finally {
      setGeneratingCode(false);
    }
  };

  const handleCopyCode = async () => {
    if (!pairingCode) return;
    try {
      await navigator.clipboard.writeText(pairingCode.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleRevoke = async (conn: BrowserConnection) => {
    if (!session?.access_token) return;
    setBusyActionId(conn.id);
    setErrorMsg(null);
    try {
      await revokeBrowserConnection(session.access_token, conn.id);
      await loadOverview(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to revoke connection.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleApprove = async (actionId: string) => {
    if (!session?.access_token) return;
    setBusyActionId(actionId);
    setErrorMsg(null);
    try {
      await approveBrowserAction(session.access_token, actionId);
      showNotice(t.browser.commandQueued);
      await loadOverview(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to approve action.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleCancel = async (actionId: string) => {
    if (!session?.access_token) return;
    setBusyActionId(actionId);
    setErrorMsg(null);
    try {
      await cancelBrowserAction(session.access_token, actionId);
      await loadOverview(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to cancel action.');
    } finally {
      setBusyActionId(null);
    }
  };

  const handleQuickCommand = async (payload: Parameters<typeof sendQuickBrowserCommand>[1]) => {
    if (!session?.access_token || sendingCommand) return;
    setSendingCommand(true);
    setErrorMsg(null);
    try {
      await sendQuickBrowserCommand(session.access_token, payload);
      showNotice(t.browser.commandQueued);
      await loadOverview(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to queue browser command.');
    } finally {
      setSendingCommand(false);
    }
  };

  const handleSavePreferences = async () => {
    if (!session?.access_token || !draftPrefs || savingPrefs) return;
    setSavingPrefs(true);
    setErrorMsg(null);
    try {
      const blocked = blockedDomainsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const updated = await updateBrowserPreferences(session.access_token, {
        extension_enabled: draftPrefs.extension_enabled,
        allow_page_inspection: draftPrefs.allow_page_inspection,
        allow_page_interaction: draftPrefs.allow_page_interaction,
        require_approval_sensitive: draftPrefs.require_approval_sensitive,
        auto_approve_safe_navigation: draftPrefs.auto_approve_safe_navigation,
        blocked_domains: blocked,
      });
      setDraftPrefs(updated);
      setBlockedDomainsInput(updated.blocked_domains.join(', '));
      setOverview((prev) => (prev ? { ...prev, preferences: updated } : prev));
      showNotice(t.browser.prefsSaved);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save privacy settings.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const activeConn = overview?.activeConnection || null;
  const isOnline = Boolean(activeConn?.is_online && overview?.preferences.extension_enabled);
  const openTabs = activeConn?.open_tabs_json || [];

  return (
    <DashboardLayout pageTitle={t.browser.pageTitle}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                {t.browser.pageTitle}
              </h2>
              <StatusBadge
                overview={overview}
                labels={{
                  online: t.browser.statusOnline,
                  offline: t.browser.statusOffline,
                  paused: t.browser.statusPaused,
                  disconnected: t.browser.statusDisconnected,
                }}
              />
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">{t.browser.subtitle}</p>
          </div>
          <button
            type="button"
            disabled={refreshing || loading}
            onClick={() => loadOverview(true)}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={cn('w-4 h-4', refreshing && 'animate-spin')} />
            <span>{t.browser.refreshAction}</span>
          </button>
        </div>

        {/* Mobile Desktop Notice */}
        <div className="md:hidden rounded-xl border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2.5">
          <Laptop className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
          <span>{t.browser.desktopOnlyNotice}</span>
        </div>

        {/* Migration Pending Alert */}
        {migrationRequired && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                {t.browser.migrationRequiredTitle}
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                {t.browser.migrationRequiredBody}
              </p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}
        {noticeMsg && (
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{noticeMsg}</span>
          </div>
        )}

        {loading && !migrationRequired ? (
          <div className="flex items-center justify-center py-16 text-slate-500 dark:text-slate-400 gap-2 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{t.common.loading}</span>
          </div>
        ) : (
          !migrationRequired && (
            <>
              {/* Pending Human Approvals */}
              {(overview?.pendingApprovals.length || 0) > 0 && (
                <section className="rounded-xl border border-amber-300 dark:border-amber-700/70 bg-amber-50/60 dark:bg-amber-950/25 p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {t.browser.approvalsHeading}
                      </h3>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold tabular-nums bg-amber-200 text-amber-900 dark:bg-amber-900/70 dark:text-amber-200">
                      {overview?.pendingApprovals.length}
                    </span>
                  </div>

                  <div className="space-y-3">
                    {overview?.pendingApprovals.map((action) => (
                      <div
                        key={action.id}
                        className="rounded-lg border border-amber-200 dark:border-amber-800/60 bg-white dark:bg-[#111827] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                              {t.browser.riskSensitive}
                            </span>
                            <span className="text-xs font-mono text-slate-400">
                              {action.action_type}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {action.summary}
                          </p>
                          {action.target_url && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {action.target_url}
                            </p>
                          )}
                          {typeof action.payload_json?.approvalReason === 'string' && (
                            <p className="text-xs text-amber-800 dark:text-amber-300">
                              {action.payload_json.approvalReason}
                            </p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busyActionId === action.id}
                            onClick={() => handleApprove(action.id)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{t.browser.approveAndRunBtn}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyActionId === action.id}
                            onClick={() => handleCancel(action.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>{t.browser.cancelBtn}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Pairing + Devices Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Pairing Card */}
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {t.browser.pairingHeading}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {t.browser.pairingDesc}
                  </p>

                  <form onSubmit={handleGeneratePairingCode} className="space-y-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="browser-device-label"
                        className="text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        {t.browser.deviceLabelField}
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="browser-device-label"
                          type="text"
                          maxLength={80}
                          value={deviceLabel}
                          onChange={(e) => setDeviceLabel(e.target.value)}
                          placeholder={t.browser.deviceLabelPlaceholder}
                          className="flex-1 px-3 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="submit"
                          disabled={generatingCode}
                          className="px-4 py-2 min-h-[40px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          {generatingCode ? t.browser.generatingCode : t.browser.generateCodeBtn}
                        </button>
                      </div>
                    </div>
                  </form>

                  {pairingCode && (
                    <div className="rounded-lg border border-blue-200 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-2xl font-bold tracking-widest text-slate-900 dark:text-white">
                          {pairingCode.code}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyCode}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-700 bg-white dark:bg-slate-900 text-xs font-semibold text-blue-700 dark:text-blue-300 cursor-pointer"
                        >
                          {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedCode ? t.browser.copiedCode : t.browser.copyCodeBtn}</span>
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        {t.browser.codeExpiresLabel}{' '}
                        {new Date(pairingCode.expiresAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  )}

                  <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-1.5">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {t.browser.installStepsTitle}
                    </p>
                    <ol className="list-decimal list-inside text-xs text-slate-600 dark:text-slate-400 space-y-1 leading-relaxed">
                      <li>{t.browser.installStep1}</li>
                      <li>{t.browser.installStep2}</li>
                      <li>{t.browser.installStep3}</li>
                    </ol>
                  </div>
                </section>

                {/* Connected Devices Card */}
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Laptop className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {t.browser.devicesHeading}
                    </h3>
                  </div>

                  {(overview?.connections.length || 0) === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                      {t.browser.noDevices}
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {overview?.connections.map((conn) => (
                        <div
                          key={conn.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3.5 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {conn.device_label}
                              </span>
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[10px] font-semibold',
                                  conn.is_online
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : conn.status === 'revoked'
                                      ? 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                                      : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                )}
                              >
                                {conn.is_online
                                  ? t.browser.connectedLabel
                                  : conn.status === 'revoked'
                                    ? t.browser.revokedLabel
                                    : t.browser.disconnectedLabel}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {conn.browser_name} {conn.browser_version} · v{conn.extension_version} ·{' '}
                              {conn.open_tabs_json.length} {t.browser.tabsCountLabel}
                            </p>
                            {conn.last_seen_at && (
                              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                                {t.browser.lastSeenLabel}:{' '}
                                {new Date(conn.last_seen_at).toLocaleString()}
                              </p>
                            )}
                          </div>
                          {conn.status !== 'revoked' && (
                            <button
                              type="button"
                              disabled={busyActionId === conn.id}
                              onClick={() => handleRevoke(conn)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-50 shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t.browser.revokeBtn}</span>
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Quick AI Prompts */}
                  <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      {t.browser.aiPromptHeading}
                    </p>
                    <div className="flex flex-col gap-1.5">
                      {[t.browser.aiPrompt1, t.browser.aiPrompt2, t.browser.aiPrompt3].map((prompt) => (
                        <Link
                          key={prompt}
                          to="/app/assistant"
                          className="text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 hover:border-blue-300 dark:hover:border-blue-700 transition-colors"
                        >
                          “{prompt}”
                        </Link>
                      ))}
                    </div>
                  </div>
                </section>
              </div>

              {/* Quick Safe Commands */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {t.browser.quickActionsHeading}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!isOnline || sendingCommand}
                      onClick={() => handleQuickCommand({ action_type: 'go_back' })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{t.browser.backBtn}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!isOnline || sendingCommand}
                      onClick={() => handleQuickCommand({ action_type: 'go_forward' })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                    >
                      <span>{t.browser.forwardBtn}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!isOnline || sendingCommand}
                      onClick={() => handleQuickCommand({ action_type: 'inspect_page' })}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{t.browser.inspectBtn}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!quickUrl.trim()) return;
                      handleQuickCommand({ action_type: 'open_new_tab', url: quickUrl.trim() });
                      setQuickUrl('');
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={quickUrl}
                      onChange={(e) => setQuickUrl(e.target.value)}
                      placeholder={t.browser.urlPlaceholder}
                      disabled={!isOnline}
                      className="flex-1 px-3 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={!isOnline || sendingCommand || !quickUrl.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer disabled:opacity-40 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t.browser.openUrlBtn}</span>
                    </button>
                  </form>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!quickSearch.trim()) return;
                      handleQuickCommand({ action_type: 'search_google', query: quickSearch.trim() });
                      setQuickSearch('');
                    }}
                    className="flex gap-2"
                  >
                    <input
                      type="text"
                      value={quickSearch}
                      onChange={(e) => setQuickSearch(e.target.value)}
                      placeholder={t.browser.searchPlaceholder}
                      disabled={!isOnline}
                      className="flex-1 px-3 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 disabled:opacity-50"
                    />
                    <button
                      type="submit"
                      disabled={!isOnline || sendingCommand || !quickSearch.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold cursor-pointer disabled:opacity-40 shrink-0"
                    >
                      <Search className="w-3.5 h-3.5" />
                      <span>{t.browser.searchBtn}</span>
                    </button>
                  </form>
                </div>
              </section>

              {/* Active & Open Tabs */}
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {t.browser.tabsHeading}
                  </h3>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {openTabs.length}
                  </span>
                </div>

                {openTabs.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                    {t.browser.noTabs}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200/80 dark:divide-slate-800 max-h-80 overflow-y-auto">
                    {openTabs.map((tab) => (
                      <div
                        key={tab.id}
                        className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {tab.title || 'Untitled tab'}
                            </span>
                            {tab.active && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 shrink-0">
                                {t.browser.activeTabBadge}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {tab.url}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={!isOnline || sendingCommand}
                            onClick={() => handleQuickCommand({ action_type: 'switch_to_tab', tab_id: tab.id })}
                            className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                          >
                            {t.browser.switchTabBtn}
                          </button>
                          <button
                            type="button"
                            disabled={!isOnline || sendingCommand}
                            onClick={() => handleQuickCommand({ action_type: 'reload_tab', tab_id: tab.id })}
                            aria-label={t.browser.reloadTabBtn}
                            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                          >
                            <RotateCw className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={!isOnline || sendingCommand}
                            onClick={() => handleQuickCommand({ action_type: 'close_tab', tab_id: tab.id })}
                            aria-label={t.browser.closeTabBtn}
                            className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-40"
                          >
                            <XCircle className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Privacy Controls + Action History */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Permissions & Privacy */}
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {t.browser.prefsHeading}
                    </h3>
                  </div>

                  {draftPrefs && (
                    <div className="space-y-3.5">
                      {(
                        [
                          ['extension_enabled', t.browser.prefsEnabledLabel, t.browser.prefsEnabledDesc],
                          ['allow_page_inspection', t.browser.prefsInspectLabel, t.browser.prefsInspectDesc],
                          ['allow_page_interaction', t.browser.prefsInteractLabel, t.browser.prefsInteractDesc],
                          ['require_approval_sensitive', t.browser.prefsApproveSensitiveLabel, t.browser.prefsApproveSensitiveDesc],
                          ['auto_approve_safe_navigation', t.browser.prefsAutoSafeLabel, t.browser.prefsAutoSafeDesc],
                        ] as const
                      ).map(([field, label, desc]) => (
                        <label
                          key={field}
                          className="flex items-start gap-3 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(draftPrefs[field])}
                            onChange={(e) =>
                              setDraftPrefs((prev) =>
                                prev ? { ...prev, [field]: e.target.checked } : prev
                              )
                            }
                            className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                          />
                          <div className="space-y-0.5">
                            <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {label}
                            </span>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                              {desc}
                            </span>
                          </div>
                        </label>
                      ))}

                      <div className="space-y-1 pt-1">
                        <label
                          htmlFor="blocked-domains-input"
                          className="block text-xs font-semibold text-slate-900 dark:text-slate-100"
                        >
                          {t.browser.blockedDomainsLabel}
                        </label>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t.browser.blockedDomainsDesc}
                        </p>
                        <input
                          id="blocked-domains-input"
                          type="text"
                          value={blockedDomainsInput}
                          onChange={(e) => setBlockedDomainsInput(e.target.value)}
                          placeholder={t.browser.blockedDomainsPlaceholder}
                          className="w-full px-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>

                      <button
                        type="button"
                        disabled={savingPrefs}
                        onClick={handleSavePreferences}
                        className="px-4 py-2 min-h-[38px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {savingPrefs ? t.common.saving : t.browser.savePrefsBtn}
                      </button>
                    </div>
                  )}

                  <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-200/80 dark:border-slate-800 leading-relaxed">
                    {t.browser.securityNote}
                  </p>
                </section>

                {/* Recent Actions History */}
                <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {t.browser.historyHeading}
                  </h3>

                  {(overview?.recentActions.length || 0) === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                      {t.browser.historyEmpty}
                    </p>
                  ) : (
                    <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                      {overview?.recentActions.map((act) => (
                        <div
                          key={act.id}
                          className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {act.summary}
                            </span>
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0',
                                actionStatusClasses(act.status)
                              )}
                            >
                              {act.status.replace('_', ' ')}
                            </span>
                          </div>
                          {act.error_message && (
                            <p className="text-[11px] text-red-600 dark:text-red-400">
                              {act.error_message}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-400 dark:text-slate-500 font-mono tabular-nums">
                            {act.action_type} · {new Date(act.created_at).toLocaleString()}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </>
          )
        )}
      </div>
    </DashboardLayout>
  );
}
