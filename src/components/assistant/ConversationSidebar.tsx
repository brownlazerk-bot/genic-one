import { Check, MessageSquare, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import type { AiConversation } from '../../types/assistant';
import { cn } from '../../utilities/cn';

interface ConversationSidebarProps {
  conversations: AiConversation[];
  activeId: string | null;
  loading: boolean;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onRequestDelete: (conversation: AiConversation) => void;
}

export function ConversationSidebar({
  conversations,
  activeId,
  loading,
  onSelect,
  onNewChat,
  onRename,
  onRequestDelete,
}: ConversationSidebarProps) {
  const { t } = useLanguage();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [savingRename, setSavingRename] = useState(false);

  const startEditing = (conv: AiConversation) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setDraftTitle('');
  };

  const submitRename = async (e: FormEvent, id: string) => {
    e.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    setSavingRename(true);
    try {
      await onRename(id, trimmed);
      setEditingId(null);
    } finally {
      setSavingRename(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-white dark:bg-[#111827]">
      <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
          {t.assistant.historyTitle}
        </span>
        <button
          type="button"
          onClick={onNewChat}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors cursor-pointer shrink-0"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>{t.assistant.newChat}</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loading ? (
          <div className="space-y-2 p-2">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800/70 animate-pulse"
              />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {t.assistant.historyEmpty}
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeId;
            const isEditing = editingId === conv.id;

            if (isEditing) {
              return (
                <form
                  key={conv.id}
                  onSubmit={(e) => submitRename(e, conv.id)}
                  className="p-2 rounded-lg border border-blue-500/40 bg-slate-50 dark:bg-slate-900 space-y-2"
                >
                  <input
                    type="text"
                    maxLength={160}
                    autoFocus
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder={t.assistant.renamePlaceholder}
                    className="w-full px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={cancelEditing}
                      disabled={savingRename}
                      aria-label={t.common.cancel}
                      className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="submit"
                      disabled={savingRename || !draftTitle.trim()}
                      aria-label={t.common.save}
                      className="p-1.5 rounded-md bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </form>
              );
            }

            return (
              <div
                key={conv.id}
                className={cn(
                  'group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg transition-colors',
                  isActive
                    ? 'bg-slate-100 dark:bg-blue-600/15 text-slate-950 dark:text-blue-200 border border-slate-200 dark:border-blue-500/25'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-transparent'
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelect(conv.id)}
                  className="flex-1 min-w-0 flex items-center gap-2.5 text-left py-0.5 cursor-pointer focus-visible:outline-none"
                >
                  <MessageSquare className="w-3.5 h-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium truncate">{conv.title}</p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-0.5">
                      {new Date(conv.last_message_at).toLocaleDateString()}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-0.5 shrink-0 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => startEditing(conv)}
                    title={t.assistant.renameAction}
                    aria-label={`${t.assistant.renameAction} ${conv.title}`}
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-700/70 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDelete(conv)}
                    title={t.assistant.deleteAction}
                    aria-label={`${t.assistant.deleteAction} ${conv.title}`}
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
