import { useLanguage } from '../../hooks/useLanguage';
import type { UserMemory } from '../../types/memory';

interface ConfirmDeleteDialogProps {
  memory: UserMemory | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmDeleteDialog({
  memory,
  deleting,
  onCancel,
  onConfirm,
}: ConfirmDeleteDialogProps) {
  const { t } = useLanguage();

  if (!memory) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      aria-describedby="confirm-delete-desc"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 shadow-xl space-y-5">
        <div className="space-y-2">
          <h2
            id="confirm-delete-title"
            className="font-display text-lg font-semibold text-slate-950 dark:text-white"
          >
            {t.memory.confirmDeleteTitle}
          </h2>
          <p
            id="confirm-delete-desc"
            className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
          >
            {t.memory.confirmDeleteBody}
          </p>
          <p className="text-xs font-medium text-slate-800 dark:text-slate-200 pt-1 truncate">
            “{memory.title}”
          </p>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onCancel}
            disabled={deleting}
            className="px-4 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={deleting}
            className="px-4 py-2 min-h-[40px] text-sm font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
          >
            {deleting ? t.common.saving : t.memory.confirmDeleteAction}
          </button>
        </div>
      </div>
    </div>
  );
}
