import { ArrowRight, Bot, Brain, Settings, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { SUPPORTED_LANGUAGES } from '../translations';

export function HomePage() {
  const { user, profile } = useAuth();
  const { t } = useLanguage();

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

  const plannedModules = [
    {
      path: '/app/assistant',
      title: t.nav.assistant,
      description: t.modules.assistantDesc,
      active: true,
      phaseText: t.assistant.phaseLabel,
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
  ];

  return (
    <DashboardLayout pageTitle={t.nav.home}>
      <div className="space-y-8">
        {/* Welcome Header Card */}
        <section className="p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              GENIC <span aria-hidden="true">·</span> {t.common.phaseOneReady}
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
                {profile?.timezone || 'Africa/Kigali'}
              </dd>
            </div>
          </dl>
        </section>

        {/* Planned Future Modules */}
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
            {plannedModules.map((mod) => (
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
            ))}
          </div>
        </section>
      </div>
    </DashboardLayout>
  );
}
