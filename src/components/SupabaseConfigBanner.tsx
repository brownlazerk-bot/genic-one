import { AlertCircle, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';

export function SupabaseConfigBanner() {
  const { supabaseConfigured, configIssue, loading, retryConfigCheck } = useAuth();
  const { t } = useLanguage();
  const [retrying, setRetrying] = useState(false);

  if (loading || supabaseConfigured) {
    return null;
  }

  const message =
    configIssue === 'endpoint_unreachable'
      ? t.auth.errors.configUnreachable
      : t.auth.errors.configMissing;

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await retryConfigCheck();
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div
      role="status"
      className="mb-6 p-4 rounded-xl border border-amber-300/80 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 flex items-start justify-between gap-3"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700 dark:text-amber-400" />
        <div className="text-xs leading-relaxed space-y-1">
          <p className="font-medium">{message}</p>
        </div>
      </div>

      <button
        type="button"
        onClick={handleRetry}
        disabled={retrying}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-400/60 dark:border-amber-500/40 text-xs font-semibold hover:bg-amber-100/70 dark:hover:bg-amber-900/40 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
      >
        <RefreshCw className={retrying ? 'w-3 h-3 animate-spin' : 'w-3 h-3'} />
        <span>{t.auth.errors.retryConfigCheck}</span>
      </button>
    </div>
  );
}
