import { AlertTriangle } from 'lucide-react';
import { useLanguage } from '../../hooks/useLanguage';
import type { AiConversation } from '../../types/assistant';

interface ConfirmDeleteConversationDialogProps {
  conversation: AiConversation | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmDeleteConversationDialog({
  conversation,
  deleting,
  onCancel,
  onConfirm,
}: ConfirmDeleteConversationDialogProps) {
  const { t } = useLanguage();

  if (!conversation) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-conv-title"
      aria-describedby="confirm-delete-conv-desc"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl p-6 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 inline-flex items-center justify-center text-red-600 dark:text-red-400 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="space-y-1.5 min-w-0">
            <h2
              id="confirm-delete-conv-title"
              className="font-display text-base font-semibold text-slate-950 dark:text-white"
            >
              {t.assistant.confirmDeleteTitle}
            </h2>
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
              {conversation.title}
            </p>
            <p
              id="confirm-delete-conv-desc"
              className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed"
            >
              {t.assistant.confirmDeleteBody}
            </p>
          </div>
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
            {deleting ? t.common.loading : t.assistant.confirmDeleteButton}
          </button>
        </div>
      </div>
    </div>
  );
}
