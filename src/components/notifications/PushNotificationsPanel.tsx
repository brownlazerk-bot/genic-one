import { Bell, BellOff, Moon, Send, Smartphone, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useLanguage } from '../../hooks/useLanguage';
import {
  detectDeviceLabel,
  fetchPushStatus,
  isWebPushBrowserSupported,
  removePushSubscriptionByEndpoint,
  revokePushSubscription,
  savePushSubscription,
  sendTestPush,
  updatePushPreferences,
  urlBase64ToUint8Array,
  type PushPreferences,
  type PushStatusResponse,
} from '../../services/pushService';
import { formatDateTimeInTimezone, getSafeTimezone } from '../../utilities/productivityTime';

export function PushNotificationsPanel() {
  const { session, profile } = useAuth();
  const { t } = useLanguage();
  const timezone = getSafeTimezone(profile?.timezone);
  const accessToken = session?.access_token;

  const browserSupported = isWebPushBrowserSupported();
  const [permissionState, setPermissionState] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [status, setStatus] = useState<PushStatusResponse | null>(null);
  const [deviceEndpoint, setDeviceEndpoint] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  const loadStatus = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await fetchPushStatus(accessToken);
      setStatus(data);
      if (browserSupported) {
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = await reg?.pushManager.getSubscription();
        setDeviceEndpoint(sub?.endpoint || null);
        setPermissionState(Notification.permission);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t.push.loadError,
      });
    } finally {
      setLoading(false);
    }
  }, [accessToken, browserSupported, t.push.loadError]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleEnablePush = async () => {
    if (!accessToken || !status?.publicKey || !browserSupported) return;
    setFeedback(null);
    setBusy(true);
    try {
      // Request permission strictly in response to explicit user click
      const perm = await Notification.requestPermission();
      setPermissionState(perm);
      if (perm !== 'granted') {
        setFeedback({ type: 'error', text: t.push.permissionDeniedDesc });
        return;
      }

      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(status.publicKey),
        });
      }

      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error(t.push.subscribeError);
      }

      await savePushSubscription(accessToken, json, detectDeviceLabel());
      setDeviceEndpoint(json.endpoint);
      setFeedback({ type: 'success', text: t.push.enabledToast });
      await loadStatus();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t.push.subscribeError,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisableThisDevice = async () => {
    if (!accessToken || !browserSupported) return;
    setFeedback(null);
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe().catch(() => {});
        await removePushSubscriptionByEndpoint(accessToken, endpoint);
      }
      setDeviceEndpoint(null);
      setFeedback({ type: 'info', text: t.push.disabledToast });
      await loadStatus();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t.push.unsubscribeError,
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeDevice = async (id: string) => {
    if (!accessToken) return;
    setFeedback(null);
    try {
      await revokePushSubscription(accessToken, id);
      setFeedback({ type: 'info', text: t.push.revokedToast });
      await loadStatus();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t.push.unsubscribeError,
      });
    }
  };

  const handleSendTest = async () => {
    if (!accessToken) return;
    setFeedback(null);
    setTesting(true);
    try {
      const res = await sendTestPush(accessToken);
      if (res.sent > 0) {
        setFeedback({
          type: 'success',
          text: `${t.push.testSentPrefix} ${res.sent}/${res.attempted}.`,
        });
      } else if (res.skippedReason === 'no_subscriptions') {
        setFeedback({ type: 'info', text: t.push.noDevices });
      } else if (res.failed > 0) {
        setFeedback({
          type: 'error',
          text: res.errors[0] || t.push.testFailed,
        });
      } else {
        setFeedback({ type: 'info', text: t.push.testFailed });
      }
      await loadStatus();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t.push.testFailed,
      });
    } finally {
      setTesting(false);
    }
  };

  const handlePrefUpdate = async (patch: Partial<PushPreferences>) => {
    if (!accessToken || !status?.tablesReady) return;
    setSavingPrefs(true);
    setFeedback(null);
    try {
      const updated = await updatePushPreferences(accessToken, patch);
      setStatus((prev) => (prev ? { ...prev, preferences: updated } : prev));
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : t.settings.saveError,
      });
    } finally {
      setSavingPrefs(false);
    }
  };

  const isThisDeviceSubscribed = Boolean(deviceEndpoint);
  const canSubscribe =
    browserSupported &&
    Boolean(status?.configured) &&
    Boolean(status?.tablesReady) &&
    permissionState !== 'denied';

  return (
    <section className="p-5 sm:p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.push.title}
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            {t.push.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isThisDeviceSubscribed ? (
            <button
              type="button"
              onClick={handleEnablePush}
              disabled={!canSubscribe || busy || loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>{busy ? t.common.loading : t.push.enableAction}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleSendTest}
                disabled={testing || busy || !status?.configured}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{testing ? t.common.loading : t.push.testAction}</span>
              </button>
              <button
                type="button"
                onClick={handleDisableThisDevice}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-red-200 dark:border-red-500/40 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-50"
              >
                <BellOff className="w-3.5 h-3.5" />
                <span>{t.push.disableAction}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Honest status notices */}
      {!loading && !browserSupported && (
        <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-xs text-slate-700 dark:text-slate-300">
          {t.push.unsupportedBrowser}
        </div>
      )}

      {!loading && status && !status.tablesReady && (
        <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
          {t.push.migrationRequired}
        </div>
      )}

      {!loading && status && status.tablesReady && !status.configured && (
        <div className="p-3.5 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
          {t.push.notConfigured}
        </div>
      )}

      {!loading && browserSupported && permissionState === 'denied' && (
        <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
          {t.push.permissionDeniedDesc}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={
            feedback.type === 'error'
              ? 'p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300'
              : feedback.type === 'success'
                ? 'p-3.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200'
                : 'p-3.5 rounded-lg border border-blue-200 dark:border-blue-500/40 bg-blue-50 dark:bg-blue-950/30 text-xs text-blue-800 dark:text-blue-200'
          }
        >
          {feedback.text}
        </div>
      )}

      {/* Quiet Hours & Category Toggles */}
      {!loading && status && status.tablesReady && (
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-slate-100 cursor-pointer">
                <Moon className="w-4 h-4 text-slate-500 shrink-0" />
                <span>{t.push.quietHoursLabel}</span>
              </label>
              <input
                type="checkbox"
                checked={status.preferences.quiet_hours_enabled}
                disabled={savingPrefs}
                onChange={(e) => handlePrefUpdate({ quiet_hours_enabled: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.push.quietHoursDesc} ({timezone})
            </p>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span>{t.push.quietHoursStart}</span>
                <input
                  type="time"
                  value={status.preferences.quiet_hours_start}
                  disabled={!status.preferences.quiet_hours_enabled || savingPrefs}
                  onChange={(e) => handlePrefUpdate({ quiet_hours_start: e.target.value })}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                />
              </label>
              <label className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                <span>{t.push.quietHoursEnd}</span>
                <input
                  type="time"
                  value={status.preferences.quiet_hours_end}
                  disabled={!status.preferences.quiet_hours_enabled || savingPrefs}
                  onChange={(e) => handlePrefUpdate({ quiet_hours_end: e.target.value })}
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                />
              </label>
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {t.push.categoriesTitle}
            </p>
            {(
              [
                ['notify_tasks', t.nav.tasks],
                ['notify_calendar', t.nav.calendar],
                ['notify_reminders', t.nav.reminders],
                ['notify_finance', t.nav.finance],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center justify-between gap-3 py-1 text-xs sm:text-sm text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={status.preferences[key]}
                  disabled={savingPrefs}
                  onChange={(e) => handlePrefUpdate({ [key]: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Active Subscriptions List */}
      {!loading && status && status.tablesReady && (
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {t.push.devicesTitle}
            </p>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {status.subscriptions.length}
            </span>
          </div>

          {status.subscriptions.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.push.noDevices}</p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {status.subscriptions.map((sub) => (
                <li
                  key={sub.id}
                  className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Smartphone className="w-4 h-4 text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {sub.deviceLabel}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {sub.endpointHost}
                        {sub.lastSentAt
                          ? ` · ${formatDateTimeInTimezone(sub.lastSentAt, timezone)}`
                          : ''}
                        {sub.lastError ? ` · ${sub.lastError}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRevokeDevice(sub.id)}
                    aria-label={t.push.revokeAction}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t.push.revokeAction}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
