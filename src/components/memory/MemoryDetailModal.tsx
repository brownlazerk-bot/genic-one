import { Pencil, Power, Trash2, X } from 'lucide-react';
import { useLanguage } from '../../hooks/useLanguage';
import type { UserMemory } from '../../types/memory';

interface MemoryDetailModalProps {
  memory: UserMemory | null;
  onClose: () => void;
  onEdit: (memory: UserMemory) => void;
  onToggleActive: (memory: UserMemory) => void;
  onRequestDelete: (memory: UserMemory) => void;
}

export function MemoryDetailModal({
  memory,
  onClose,
  onEdit,
  onToggleActive,
  onRequestDelete,
}: MemoryDetailModalProps) {
  const { t } = useLanguage();

  if (!memory) return null;

  const categoryLabel =
    (t.memory.builtInCategories as Record<string, string>)[memory.category] ||
    memory.category;

  const importanceLabel = {
    low: t.memory.importanceLow,
    medium: t.memory.importanceMedium,
    high: t.memory.importanceHigh,
  }[memory.importance];

  const sourceLabel = {
    manual: t.memory.sourceManual,
    onboarding: t.memory.sourceOnboarding,
    settings: t.memory.sourceSettings,
    assistant_confirmed: t.memory.sourceAssistant,
  }[memory.source];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="memory-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 truncate">
            <span>{categoryLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{importanceLabel}</span>
            <span aria-hidden="true">·</span>
            <span>
              {memory.is_active
                ? t.memory.statusActiveText
                : t.memory.statusPausedText}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.cancel}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <h2
            id="memory-detail-title"
            className="font-display text-xl font-semibold text-slate-950 dark:text-white"
          >
            {memory.title}
          </h2>

          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
            {memory.content}
          </p>

          <dl className="grid grid-cols-3 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">
                {t.memory.sourceLabel}
              </dt>
              <dd className="mt-1 font-medium text-slate-800 dark:text-slate-200">
                {sourceLabel}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">
                {t.memory.createdLabel}
              </dt>
              <dd className="mt-1 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {new Date(memory.created_at).toLocaleDateString()}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">
                {t.memory.updatedLabel}
              </dt>
              <dd className="mt-1 font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {new Date(memory.updated_at).toLocaleDateString()}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => onToggleActive(memory)}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Power className="w-3.5 h-3.5" />
              <span>
                {memory.is_active
                  ? t.memory.deactivateAction
                  : t.memory.activateAction}
              </span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onRequestDelete(memory)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-medium rounded-lg border border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t.memory.deleteMemory}</span>
              </button>
              <button
                type="button"
                onClick={() => onEdit(memory)}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{t.memory.editMemory}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
