import { ShieldCheck } from 'lucide-react';
import { useLanguage } from '../../hooks/useLanguage';
import type { MemoryPreferences, MemoryPreferencesUpdateInput } from '../../types/memory';

interface MemoryConsentPanelProps {
  preferences: MemoryPreferences | null;
  saving: boolean;
  statusMessage: { type: 'success' | 'error'; text: string } | null;
  onUpdate: (patch: MemoryPreferencesUpdateInput) => Promise<void>;
}

export function MemoryConsentPanel({
  preferences,
  saving,
  statusMessage,
  onUpdate,
}: MemoryConsentPanelProps) {
  const { t } = useLanguage();

  if (!preferences) {
    return null;
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <section className="p-6 sm:p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            {t.memory.consentTitle}
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t.memory.consentSubtitle}
          </p>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
          <label className="flex items-start justify-between gap-4 py-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {t.memory.consentMemoryEnabledLabel}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {t.memory.consentMemoryEnabledDesc}
              </p>
            </div>
            <input
              type="checkbox"
              disabled={saving}
              checked={preferences.memory_enabled}
              onChange={(e) => onUpdate({ memory_enabled: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </label>

          <label className="flex items-start justify-between gap-4 py-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {t.memory.consentAutoSaveLabel}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {t.memory.consentAutoSaveDesc}
              </p>
            </div>
            <input
              type="checkbox"
              disabled={saving || !preferences.memory_enabled}
              checked={preferences.auto_save_enabled}
              onChange={(e) => onUpdate({ auto_save_enabled: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 disabled:opacity-40"
            />
          </label>

          <label className="flex items-start justify-between gap-4 pt-4 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {t.memory.consentRequireConfirmLabel}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {t.memory.consentRequireConfirmDesc}
              </p>
            </div>
            <input
              type="checkbox"
              disabled={saving || !preferences.memory_enabled}
              checked={preferences.require_confirmation}
              onChange={(e) => onUpdate({ require_confirmation: e.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600 disabled:opacity-40"
            />
          </label>
        </div>

        {statusMessage && (
          <div
            role={statusMessage.type === 'error' ? 'alert' : 'status'}
            className={
              statusMessage.type === 'error'
                ? 'p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300'
                : 'p-3.5 rounded-lg border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-800 dark:text-emerald-200'
            }
          >
            {statusMessage.text}
          </div>
        )}
      </section>

      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1525] flex items-start gap-3.5">
        <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
        <div className="space-y-1">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.memory.consentExplanationTitle}
          </h4>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {t.memory.consentExplanationBody}
          </p>
        </div>
      </section>
    </div>
  );
}
