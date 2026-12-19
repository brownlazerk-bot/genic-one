import { Download, Share, X } from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { cn } from '../../utilities/cn';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export function PWAInstallButton({ compact = false, className }: PWAInstallButtonProps) {
  const { isStandalone, canInstall, isIosSafari, installing, promptInstall } = usePWAInstall();
  const { t } = useLanguage();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isStandalone || (!canInstall && !isIosSafari)) {
    return null;
  }

  const handleClick = async () => {
    if (canInstall) {
      await promptInstall();
    } else if (isIosSafari) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={installing}
        className={cn(
          'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50',
          compact ? 'px-3 py-2 min-h-[38px] text-xs font-medium' : 'px-4 py-2.5 min-h-[42px] text-sm font-medium',
          className
        )}
      >
        {isIosSafari && !canInstall ? (
          <Share className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        ) : (
          <Download className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
        )}
        <span className="truncate">{t.pwa.installAction}</span>
      </button>

      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h3
                id="ios-install-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-white"
              >
                {t.pwa.iosInstallTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                aria-label={t.common.close}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {t.pwa.iosInstallSteps}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-sm font-medium cursor-pointer"
              >
                {t.common.close}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
