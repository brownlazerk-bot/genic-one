import { ArrowLeft, Layers } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';

export type FutureModuleKey = 'assistant' | 'memory' | 'finance' | 'goals' | 'activity';

export function ModulePlaceholderPage({ moduleKey }: { moduleKey: FutureModuleKey }) {
  const { t } = useLanguage();

  const titleMap: Record<FutureModuleKey, string> = {
    assistant: t.nav.assistant,
    memory: t.nav.memory,
    finance: t.nav.finance,
    goals: t.nav.goals,
    activity: t.nav.activity,
  };

  const descMap: Record<FutureModuleKey, string> = {
    assistant: t.modules.assistantDesc,
    memory: t.modules.memoryDesc,
    finance: t.modules.financeDesc,
    goals: t.modules.goalsDesc,
    activity: t.modules.activityDesc,
  };

  const title = titleMap[moduleKey];
  const description = descMap[moduleKey];

  return (
    <DashboardLayout pageTitle={title}>
      <div className="max-w-2xl p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-6">
        <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 inline-flex items-center justify-center text-slate-700 dark:text-slate-300">
          <Layers className="w-5 h-5" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.common.comingSoon}
          </p>
          <h2 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
            {title}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {description}
          </p>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          <p>{t.dashboard.placeholderNotice}</p>
          <p>{t.dashboard.placeholderAccountBoundary}</p>
        </div>

        <div>
          <Link
            to="/app"
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>{t.dashboard.returnHome}</span>
          </Link>
        </div>
      </div>
    </DashboardLayout>
  );
}
