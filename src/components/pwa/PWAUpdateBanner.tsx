import { RefreshCw, X } from 'lucide-react';
import { useLanguage } from '../../hooks/useLanguage';
import { useServiceWorker } from '../../hooks/useServiceWorker';

export function PWAUpdateBanner() {
  const { updateAvailable, applyUpdate, dismissUpdate } = useServiceWorker();
  const { t } = useLanguage();

  if (!updateAvailable) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-50 p-4 rounded-xl border border-blue-200 dark:border-blue-500/40 bg-white dark:bg-[#0F172A] shadow-xl flex items-start justify-between gap-3"
    >
      <div className="space-y-2 min-w-0">
        <p className="text-sm font-semibold text-slate-900 dark:text-white">
          {t.pwa.updateTitle}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          {t.pwa.updateDesc}
        </p>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={applyUpdate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.pwa.updateAction}</span>
          </button>
          <button
            type="button"
            onClick={dismissUpdate}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {t.pwa.updateLater}
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={dismissUpdate}
        aria-label={t.common.close}
        className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
