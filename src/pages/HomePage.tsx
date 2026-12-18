import {
  AlarmClock,
  ArrowRight,
  Bell,
  Bot,
  Brain,
  Calendar,
  CheckSquare,
  Clock,
  MapPin,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  fetchCalendarEvents,
  fetchNotifications,
  fetchReminders,
  fetchTasks,
} from '../services/productivityService';
import { SUPPORTED_LANGUAGES } from '../translations';
import type {
  CalendarOccurrence,
  TaskCounts,
  TaskPriority,
  UserReminder,
  UserTask,
} from '../types/productivity';
import { cn } from '../utilities/cn';
import {
  addDaysToYmd,
  formatDateTimeInTimezone,
  formatTimeOnlyInTimezone,
  getSafeTimezone,
  getTodayYmdInTimezone,
  zonedDateTimeToUtcIso,
} from '../utilities/productivityTime';

const PRIORITY_BADGE_CLASSES: Record<TaskPriority, string> = {
  low: 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  medium:
    'border-blue-200 dark:border-blue-500/30 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300',
  high: 'border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
  urgent:
    'border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300',
};

export function HomePage() {
  const { user, session, profile } = useAuth();
  const { t, language } = useLanguage();

  const timezone = getSafeTimezone(profile?.timezone);

  const [loadingProductivity, setLoadingProductivity] = useState(true);
  const [taskCounts, setTaskCounts] = useState<TaskCounts>({
    pending: 0,
    overdue: 0,
    today: 0,
    upcoming: 0,
    completed: 0,
    archived: 0,
  });
  const [previewTasks, setPreviewTasks] = useState<UserTask[]>([]);
  const [upcomingEvents, setUpcomingEvents] = useState<CalendarOccurrence[]>([]);
  const [activeReminders, setActiveReminders] = useState<UserReminder[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);

  useEffect(() => {
    let cancelled = false;

    async function loadSummary() {
      if (!session?.access_token) {
        if (!cancelled) setLoadingProductivity(false);
        return;
      }

      setLoadingProductivity(true);
      const todayYmd = getTodayYmdInTimezone(timezone);
      const nextWeekYmd = addDaysToYmd(todayYmd, 7);
      const startIso = zonedDateTimeToUtcIso(todayYmd, '00:00', timezone) || new Date().toISOString();
      const endIso =
        zonedDateTimeToUtcIso(nextWeekYmd, '23:59', timezone) ||
        new Date(Date.now() + 7 * 86400_000).toISOString();

      const [tasksRes, eventsRes, remindersRes, notificationsRes] = await Promise.allSettled([
        fetchTasks(session.access_token, { bucket: 'all' }),
        fetchCalendarEvents(session.access_token, { startIso, endIso }),
        fetchReminders(session.access_token, 'all'),
        fetchNotifications(session.access_token, 'unread'),
      ]);

      if (cancelled) return;

      if (tasksRes.status === 'fulfilled') {
        setTaskCounts(tasksRes.value.counts);
        const pending = tasksRes.value.tasks.filter((task) => task.status === 'pending');
        setPreviewTasks(pending.slice(0, 4));
      }

      if (eventsRes.status === 'fulfilled') {
        const nowMs = Date.now();
        const futureOrOngoing = eventsRes.value.events
          .filter((ev) => new Date(ev.occurrence_end_at).getTime() >= nowMs - 3600_000)
          .slice(0, 4);
        setUpcomingEvents(futureOrOngoing);
      }

      if (remindersRes.status === 'fulfilled') {
        const active = remindersRes.value.filter(
          (r) => r.status === 'pending' || r.status === 'snoozed'
        );
        setActiveReminders(active.slice(0, 4));
      }

      if (notificationsRes.status === 'fulfilled') {
        setUnreadNotifications(notificationsRes.value.unreadCount);
      }

      setLoadingProductivity(false);
    }

    loadSummary();
    return () => {
      cancelled = true;
    };
  }, [session?.access_token, timezone]);

  const displayName =
    profile?.display_name ||
    (typeof user?.user_metadata?.display_name === 'string'
      ? user.user_metadata.display_name
      : '') ||
    user?.email?.split('@')[0] ||
    'User';

  const activeLanguageLabel =
    SUPPORTED_LANGUAGES.find((l) => l.code === (profile?.language || 'en'))
      ?.nativeLabel || 'English';

  const themeLabelMap = {
    light: t.theme.light,
    dark: t.theme.dark,
    system: t.theme.system,
  };

  const priorityLabelMap: Record<TaskPriority, string> = {
    low: t.tasks.priorityLow,
    medium: t.tasks.priorityMedium,
    high: t.tasks.priorityHigh,
    urgent: t.tasks.priorityUrgent,
  };

  const workspaceModules: Array<{
    path: string | null;
    title: string;
    description: string;
    active: boolean;
    phaseText: string;
  }> = [
    {
      path: '/app/assistant',
      title: t.nav.assistant,
      description: t.modules.assistantDesc,
      active: true,
      phaseText: t.assistant.phaseLabel,
    },
    {
      path: '/app/tasks',
      title: t.nav.tasks,
      description: t.tasks.subtitle,
      active: true,
      phaseText: t.tasks.phaseLabel,
    },
    {
      path: '/app/calendar',
      title: t.nav.calendar,
      description: t.calendar.subtitle,
      active: true,
      phaseText: t.calendar.phaseLabel,
    },
    {
      path: '/app/reminders',
      title: t.nav.reminders,
      description: t.reminders.subtitle,
      active: true,
      phaseText: t.reminders.phaseLabel,
    },
    {
      path: '/app/notifications',
      title: t.nav.notifications,
      description: t.notifications.subtitle,
      active: true,
      phaseText: t.notifications.phaseLabel,
    },
    {
      path: '/app/memory',
      title: t.nav.memory,
      description: t.modules.memoryDesc,
      active: true,
      phaseText: t.memory.phaseLabel,
    },
    {
      path: '/app/finance',
      title: t.nav.finance,
      description: t.modules.financeDesc,
      active: false,
      phaseText: t.common.comingSoon,
    },
    {
      path: '/app/goals',
      title: t.nav.goals,
      description: t.modules.goalsDesc,
      active: false,
      phaseText: t.common.comingSoon,
    },
    {
      path: '/app/activity',
      title: t.nav.activity,
      description: t.modules.activityDesc,
      active: false,
      phaseText: t.common.comingSoon,
    },
    {
      path: null,
      title: t.dashboard.musicControlTitle,
      description: t.modules.musicDesc,
      active: false,
      phaseText: t.common.comingSoon,
    },
  ];

  return (
    <DashboardLayout pageTitle={t.nav.home}>
      <div className="space-y-8">
        {/* Welcome Header Card */}
        <section className="p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              GENIC <span aria-hidden="true">·</span> {t.tasks.phaseLabel}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-950 dark:text-white">
              {t.dashboard.welcomePrefix} {displayName}
            </h2>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              {t.dashboard.homeIntroTitle}
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
              {t.dashboard.homeIntroBody}
            </p>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3">
            <Link
              to="/app/assistant"
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-sm font-medium transition-colors"
            >
              <Bot className="w-4 h-4 shrink-0" />
              <span>{t.nav.assistant}</span>
            </Link>
            <Link
              to="/app/tasks"
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
            >
              <CheckSquare className="w-4 h-4 shrink-0" />
              <span>{t.nav.tasks}</span>
            </Link>
            <Link
              to="/app/calendar"
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>{t.nav.calendar}</span>
            </Link>
            <Link
              to="/app/reminders"
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
            >
              <AlarmClock className="w-4 h-4 shrink-0" />
              <span>{t.nav.reminders}</span>
            </Link>
            <Link
              to="/app/memory"
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
            >
              <Brain className="w-4 h-4 shrink-0" />
              <span>{t.nav.memory}</span>
            </Link>
            <Link
              to="/app/settings"
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>{t.dashboard.manageSettingsAction}</span>
            </Link>
          </div>
        </section>

        {/* Daily Productivity Overview */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.dashboard.productivitySectionTitle}
            </h3>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
              {timezone}
            </span>
          </div>

          {/* 4 Summary Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Link
              to="/app/tasks"
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-blue-300 dark:hover:border-blue-700 transition-colors space-y-2"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-medium">{t.dashboard.todayTasksLabel}</span>
                <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              </div>
              <div className="flex items-baseline gap-2.5">
                <span className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                  {loadingProductivity ? '—' : taskCounts.today}
                </span>
                {taskCounts.overdue > 0 && (
                  <span className="text-xs font-medium text-red-600 dark:text-red-400">
                    {taskCounts.overdue} {t.dashboard.overdueLabel}
                  </span>
                )}
              </div>
            </Link>

            <Link
              to="/app/calendar"
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-blue-300 dark:hover:border-blue-700 transition-colors space-y-2"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-medium">{t.dashboard.upcomingEventsLabel}</span>
                <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              </div>
              <div className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                {loadingProductivity ? '—' : upcomingEvents.length}
              </div>
            </Link>

            <Link
              to="/app/reminders"
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-blue-300 dark:hover:border-blue-700 transition-colors space-y-2"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-medium">{t.dashboard.activeRemindersLabel}</span>
                <AlarmClock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              </div>
              <div className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                {loadingProductivity ? '—' : activeReminders.length}
              </div>
            </Link>

            <Link
              to="/app/notifications"
              className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-blue-300 dark:hover:border-blue-700 transition-colors space-y-2"
            >
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="text-xs font-medium">{t.dashboard.unreadNotificationsLabel}</span>
                <Bell className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              </div>
              <div className="font-display text-2xl font-semibold text-slate-900 dark:text-white">
                {loadingProductivity ? '—' : unreadNotifications}
              </div>
            </Link>
          </div>

          {/* 2 Compact Preview Panels */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Tasks Preview */}
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckSquare className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.nav.tasks}
                    </h4>
                  </div>
                  <Link
                    to="/app/tasks"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    <span>{t.dashboard.viewAllTasks}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {loadingProductivity ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{t.common.loading}</p>
                ) : previewTasks.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {t.dashboard.noTasksToday}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                    {previewTasks.map((task) => (
                      <li key={task.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {task.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span>{task.category}</span>
                            {task.due_at && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {formatDateTimeInTimezone(task.due_at, timezone, {
                                    includeTime: task.due_has_time,
                                    locale: language,
                                  })}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <span
                          className={cn(
                            'px-2 py-0.5 text-[11px] font-medium rounded-md border shrink-0',
                            PRIORITY_BADGE_CLASSES[task.priority]
                          )}
                        >
                          {priorityLabelMap[task.priority]}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Upcoming Events & Active Reminders Preview */}
            <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
              {/* Upcoming Events */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.dashboard.upcomingEventsLabel}
                    </h4>
                  </div>
                  <Link
                    to="/app/calendar"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    <span>{t.dashboard.viewCalendar}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {loadingProductivity ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{t.common.loading}</p>
                ) : upcomingEvents.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {t.dashboard.noUpcomingEvents}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                    {upcomingEvents.map((ev) => (
                      <li key={ev.occurrence_id} className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {ev.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 shrink-0" />
                              {ev.all_day
                                ? `${formatDateTimeInTimezone(ev.occurrence_start_at, timezone, {
                                    includeTime: false,
                                    locale: language,
                                  })} (${t.calendar.allDayBadge})`
                                : `${formatDateTimeInTimezone(ev.occurrence_start_at, timezone, {
                                    includeTime: true,
                                    locale: language,
                                  })} - ${formatTimeOnlyInTimezone(ev.occurrence_end_at, timezone)}`}
                            </span>
                            {ev.location && (
                              <span className="inline-flex items-center gap-1 truncate">
                                <MapPin className="w-3 h-3 shrink-0" />
                                {ev.location}
                              </span>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Active Reminders */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <AlarmClock className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    <h4 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.dashboard.activeRemindersLabel}
                    </h4>
                  </div>
                  <Link
                    to="/app/reminders"
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                  >
                    <span>{t.dashboard.viewReminders}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {loadingProductivity ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">{t.common.loading}</p>
                ) : activeReminders.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {t.dashboard.noActiveReminders}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                    {activeReminders.map((rem) => (
                      <li key={rem.id} className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {rem.title}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
                          {formatDateTimeInTimezone(rem.snoozed_until || rem.remind_at, timezone, {
                            includeTime: true,
                            locale: language,
                          })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Real Account & Workspace Summary */}
        <section className="p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.dashboard.accountSummaryTitle}
            </h3>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-1">
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {t.dashboard.profileStatusLabel}
              </dt>
              <dd className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {t.dashboard.profileStatusValue}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {t.dashboard.languageValueLabel}
              </dt>
              <dd className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {activeLanguageLabel}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {t.dashboard.themeValueLabel}
              </dt>
              <dd className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {themeLabelMap[profile?.theme || 'system']}
              </dd>
            </div>

            <div className="space-y-1">
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {t.dashboard.timezoneValueLabel}
              </dt>
              <dd className="text-sm font-mono text-slate-900 dark:text-slate-100">
                {timezone}
              </dd>
            </div>
          </dl>
        </section>

        {/* GENIC Modules & Roadmap */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.dashboard.roadmapTitle}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {t.dashboard.roadmapSubtitle}
            </p>
          </div>

          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
            {workspaceModules.map((mod) =>
              mod.path ? (
                <Link
                  key={mod.path}
                  to={mod.path}
                  className="flex items-center justify-between gap-4 p-5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors group"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <span>{mod.title}</span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={
                          mod.active
                            ? 'text-xs font-medium text-blue-700 dark:text-blue-400'
                            : 'text-xs font-normal text-slate-500 dark:text-slate-400'
                        }
                      >
                        {mod.phaseText}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {mod.description}
                    </p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </Link>
              ) : (
                <div
                  key={mod.title}
                  className="flex items-center justify-between gap-4 p-5"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <span>{mod.title}</span>
                      <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                        {mod.phaseText}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                      {mod.description}
                    </p>
                  </div>
                </div>
              )
            )}
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
}

