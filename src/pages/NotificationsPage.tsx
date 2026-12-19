import {
  AlarmClock,
  Bell,
  Calendar,
  Check,
  CheckCheck,
  CheckSquare,
  RefreshCw,
  Settings,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PushNotificationsPanel } from '../components/notifications/PushNotificationsPanel';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  deleteNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/productivityService';
import type { NotificationKind, UserNotification } from '../types/productivity';
import { cn } from '../utilities/cn';
import { formatDateTimeInTimezone, getSafeTimezone } from '../utilities/productivityTime';

export function NotificationsPage() {
  const { session, profile } = useAuth();
  const { t } = useLanguage();
  const timezone = getSafeTimezone(profile?.timezone);

  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<
    'all' | 'unread' | 'task_reminder' | 'event_reminder' | 'reminder' | 'finance'
  >('all');
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const loadNotifications = useCallback(
    async (isManualSync = false) => {
      if (!session?.access_token) return;
      if (isManualSync) setSyncing(true);
      else setLoading(true);
      setErrorMsg(null);

      try {
        const res = await fetchNotifications(session.access_token, filter);
        setNotifications(res.notifications);
        setUnreadCount(res.unreadCount);
        window.dispatchEvent(
          new CustomEvent('genic:notifications-updated', {
            detail: { unreadCount: res.unreadCount },
          })
        );
        if (isManualSync && res.newlyDelivered > 0) {
          setToastMsg(`${res.newlyDelivered} ${t.notifications.newCountToast}`);
        } else if (isManualSync) {
          setToastMsg(null);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [session?.access_token, filter, t.notifications.newCountToast, t.settings.saveError]
  );

  useEffect(() => {
    loadNotifications(false);
  }, [loadNotifications]);

  const handleMarkRead = async (item: UserNotification) => {
    if (!session?.access_token) return;
    try {
      await markNotificationRead(session.access_token, item.id, !item.is_read);
      await loadNotifications(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    }
  };

  const handleMarkAllRead = async () => {
    if (!session?.access_token) return;
    try {
      await markAllNotificationsRead(session.access_token);
      await loadNotifications(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    }
  };

  const handleDelete = async (id: string) => {
    if (!session?.access_token) return;
    try {
      await deleteNotification(session.access_token, id);
      await loadNotifications(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    }
  };

  const kindLabel = (k: NotificationKind) => {
    if (k === 'task_reminder') return t.notifications.kindTask;
    if (k === 'event_reminder') return t.notifications.kindEvent;
    if (k === 'reminder') return t.notifications.kindReminder;
    if (k === 'finance_bill') return t.notifications.kindFinanceBill;
    if (k === 'budget_alert') return t.notifications.kindBudgetAlert;
    if (k === 'debt_reminder') return t.notifications.kindDebtReminder;
    return t.notifications.kindSystem;
  };

  const KindIcon = (k: NotificationKind) => {
    if (k === 'task_reminder') return CheckSquare;
    if (k === 'event_reminder') return Calendar;
    if (k === 'reminder') return AlarmClock;
    if (k === 'finance_bill' || k === 'budget_alert' || k === 'debt_reminder') return Wallet;
    return Bell;
  };

  const destinationForSource = (sourceType: UserNotification['source_type']) => {
    if (sourceType === 'task') return '/app/tasks';
    if (sourceType === 'event') return '/app/calendar';
    if (sourceType === 'reminder') return '/app/reminders';
    if (
      sourceType === 'finance_recurring' ||
      sourceType === 'finance_budget' ||
      sourceType === 'finance_debt'
    ) {
      return '/app/finance';
    }
    return '/app/settings';
  };

  const filterTabs: Array<{
    id: 'all' | 'unread' | 'task_reminder' | 'event_reminder' | 'reminder' | 'finance';
    label: string;
  }> = [
    { id: 'all', label: t.notifications.filterAll },
    { id: 'unread', label: t.notifications.filterUnread },
    { id: 'task_reminder', label: t.notifications.kindTask },
    { id: 'event_reminder', label: t.notifications.kindEvent },
    { id: 'reminder', label: t.notifications.kindReminder },
    { id: 'finance', label: t.notifications.kindFinance },
  ];

  return (
    <DashboardLayout pageTitle={t.notifications.pageTitle}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              GENIC <span aria-hidden="true">·</span> {t.notifications.phaseLabel}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
                {t.notifications.pageTitle}
              </h2>
              <span className="px-2.5 py-0.5 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200">
                {unreadCount === 0
                  ? t.notifications.allCaughtUp
                  : unreadCount === 1
                    ? t.notifications.unreadCountSingular
                    : `${unreadCount} ${t.notifications.unreadCountPlural}`}
              </span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t.notifications.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => loadNotifications(true)}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={cn('w-3.5 h-3.5', syncing && 'animate-spin')} />
              <span>{t.notifications.syncNow}</span>
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{t.notifications.markAllRead}</span>
              </button>
            )}
          </div>
        </div>

        {/* Filter Tabs + Preferences Link */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {filterTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={cn(
                  'px-3.5 py-2 min-h-[36px] rounded-lg text-xs font-medium border transition-colors cursor-pointer',
                  filter === tab.id
                    ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600/20 dark:text-blue-300 dark:border-blue-500/40'
                    : 'bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <Link
            to="/app/settings"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>{t.notifications.prefsLinkLabel}</span>
          </Link>
        </div>

        {toastMsg && (
          <div className="p-3.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200">
            {toastMsg}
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

        {/* Notifications List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-20 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse"
              />
            ))}
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center space-y-2">
            <Bell className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.notifications.emptyTitle}
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {t.notifications.emptyDesc}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {notifications.map((item) => {
              const Icon = KindIcon(item.kind);
              return (
                <article
                  key={item.id}
                  className={cn(
                    'p-4 sm:p-5 rounded-xl border flex flex-col sm:flex-row sm:items-start justify-between gap-4 transition-colors',
                    item.is_read
                      ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] opacity-85'
                      : 'border-blue-300 dark:border-blue-500/40 bg-blue-50/40 dark:bg-blue-950/20'
                  )}
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={cn(
                        'w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5',
                        item.is_read
                          ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          : 'bg-blue-600/15 text-blue-700 dark:text-blue-300'
                      )}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                          {kindLabel(item.kind)}
                        </span>
                        {!item.is_read && (
                          <span className="w-2 h-2 rounded-full bg-blue-600" aria-hidden="true" />
                        )}
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t.notifications.deliveredAtLabel}{' '}
                          {formatDateTimeInTimezone(item.delivered_at, timezone)}
                        </span>
                      </div>

                      <Link
                        to={destinationForSource(item.source_type)}
                        className="block text-sm font-semibold text-slate-900 dark:text-slate-100 hover:underline"
                      >
                        {item.title}
                      </Link>
                      {item.body && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {item.body}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-start">
                    <button
                      type="button"
                      onClick={() => handleMarkRead(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{t.notifications.markRead}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      aria-label={t.notifications.deleteAction}
                      className="p-2 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <PushNotificationsPanel />
      </div>
    </DashboardLayout>
  );
}
