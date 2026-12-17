import { AlertCircle } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';

export function SupabaseConfigBanner() {
  const { supabaseConfigured, loading } = useAuth();
  const { t } = useLanguage();

  if (loading || supabaseConfigured) {
    return null;
  }

  return (
    <div
      role="status"
      className="mb-6 p-4 rounded-xl border border-amber-300/80 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 flex items-start gap-3"
    >
      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-700 dark:text-amber-400" />
      <div className="text-xs leading-relaxed space-y-1">
        <p className="font-medium">{t.auth.errors.configMissing}</p>
      </div>
    </div>
  );
}
