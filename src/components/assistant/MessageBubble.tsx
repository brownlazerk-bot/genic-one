import { Activity, BookmarkPlus, Calendar, Check, CheckSquare, Copy, BellRing, Globe, Music2, RotateCcw, Sparkles, Target, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../hooks/useLanguage';
import type { AiMessage, MemorySuggestionCandidate } from '../../types/assistant';
import { cn } from '../../utilities/cn';

interface MessageBubbleProps {
  message: AiMessage;
  isStreaming?: boolean;
  canRetry?: boolean;
  onRetry?: () => void;
  onSaveSuggestedMemory?: (
    messageId: string,
    candidate: MemorySuggestionCandidate
  ) => Promise<void>;
  savedSuggestionIds?: Set<string>;
  dismissedSuggestionIds?: Set<string>;
  onDismissSuggestion?: (messageId: string) => void;
}

function renderFormattedText(content: string) {
  const blocks = content.split(/(```[\s\S]*?```)/g);
  return blocks.map((block, index) => {
    if (block.startsWith('```') && block.endsWith('```')) {
      const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '');
      return (
        <pre
          key={index}
          className="my-2.5 p-3.5 rounded-lg bg-slate-900 dark:bg-[#080D1A] text-slate-100 border border-slate-700/70 overflow-x-auto text-xs font-mono leading-relaxed"
        >
          <code>{inner}</code>
        </pre>
      );
    }

    const paragraphs = block.split(/\n{2,}/);
    return paragraphs.map((para, pIdx) => {
      const trimmed = para.trim();
      if (!trimmed) return null;
      return (
        <p
          key={`${index}-${pIdx}`}
          className="whitespace-pre-wrap break-words leading-relaxed"
        >
          {trimmed}
        </p>
      );
    });
  });
}

export function MessageBubble({
  message,
  isStreaming = false,
  canRetry = false,
  onRetry,
  onSaveSuggestedMemory,
  savedSuggestionIds,
  dismissedSuggestionIds,
  onDismissSuggestion,
}: MessageBubbleProps) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  const [savingMemory, setSavingMemory] = useState(false);
  const [memoryActionError, setMemoryActionError] = useState<string | null>(null);

  const isUser = message.role === 'user';
  const usedMemories = message.metadata?.used_memory_count || 0;
  const suggestion = message.metadata?.memory_suggestion;
  const autoSaved = message.metadata?.auto_saved_memory;
  const productivityActions = message.metadata?.productivity_actions || [];

  const isSuggestionSaved = savedSuggestionIds?.has(message.id) ?? false;
  const isSuggestionDismissed = dismissedSuggestionIds?.has(message.id) ?? false;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleConfirmMemory = async () => {
    if (!suggestion || !onSaveSuggestedMemory) return;
    setSavingMemory(true);
    setMemoryActionError(null);
    try {
      await onSaveSuggestedMemory(message.id, suggestion);
    } catch (err) {
      setMemoryActionError(
        err instanceof Error ? err.message : t.settings.saveError
      );
    } finally {
      setSavingMemory(false);
    }
  };

  return (
    <div
      className={cn(
        'flex flex-col gap-1.5',
        isUser ? 'items-end' : 'items-start'
      )}
    >
      <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400 px-1">
        <span>{isUser ? t.assistant.youLabel : t.assistant.assistantLabel}</span>
        {!isUser && usedMemories > 0 && (
          <>
            <span aria-hidden="true">·</span>
            <span className="text-blue-700 dark:text-blue-400">
              {usedMemories === 1
                ? t.assistant.memoriesUsedSingular
                : `${usedMemories} ${t.assistant.memoriesUsedPlural}`}
            </span>
          </>
        )}
      </div>

      <div
        className={cn(
          'max-w-[90%] sm:max-w-[82%] rounded-xl px-4 py-3.5 text-sm space-y-2.5',
          isUser
            ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
            : 'bg-white dark:bg-[#111827] text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800'
        )}
      >
        {isStreaming && !message.content ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Sparkles className="w-3.5 h-3.5 animate-pulse text-blue-600 dark:text-blue-400" />
            <span>{t.assistant.thinkingLabel}</span>
          </div>
        ) : (
          <div className="space-y-2.5">{renderFormattedText(message.content)}</div>
        )}

        {!isUser && !isStreaming && message.content && (
          <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
              {new Date(message.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>

            <div className="flex items-center gap-1.5">
              {canRetry && onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{t.assistant.retryAction}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-700 dark:text-emerald-300">
                      {t.assistant.copiedLabel}
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>{t.assistant.copyAction}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Transparent badges for real productivity actions executed during this turn */}
      {!isUser && productivityActions.length > 0 && (
        <div className="max-w-[90%] sm:max-w-[82%] flex flex-wrap gap-2">
          {productivityActions.map((act, idx) => {
            const targetPath =
              act.entityType === 'event'
                ? '/app/calendar'
                : act.entityType === 'reminder'
                  ? '/app/reminders'
                  : act.entityType === 'finance'
                    ? '/app/finance'
                    : act.entityType === 'music'
                      ? '/app/music'
                      : act.entityType === 'browser'
                        ? '/app/browser'
                        : act.entityType === 'goal'
                          ? '/app/goals'
                          : act.entityType === 'activity'
                            ? '/app/activity'
                            : '/app/tasks';
            const Icon =
              act.entityType === 'event'
                ? Calendar
                : act.entityType === 'reminder'
                  ? BellRing
                  : act.entityType === 'finance'
                    ? Wallet
                    : act.entityType === 'music'
                      ? Music2
                      : act.entityType === 'browser'
                        ? Globe
                        : act.entityType === 'goal'
                          ? Target
                          : act.entityType === 'activity'
                            ? Activity
                            : CheckSquare;
            return (
              <Link
                key={`${act.tool}-${idx}`}
                to={targetPath}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-950/25 text-xs font-medium text-blue-800 dark:text-blue-200 hover:bg-blue-100/70 dark:hover:bg-blue-900/35 transition-colors"
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{act.summary}</span>
              </Link>
            );
          })}
        </div>
      )}

      {/* Transparent notice when auto_save_enabled + !require_confirmation saved a memory */}
      {!isUser && autoSaved && (
        <div className="max-w-[90%] sm:max-w-[82%] px-3.5 py-2.5 rounded-lg border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            {t.assistant.autoSavedLabel}{' '}
            <strong className="font-semibold">{autoSaved.title}</strong> ({autoSaved.category})
          </span>
          <Link
            to="/app/memory"
            className="text-xs font-semibold underline underline-offset-2 hover:opacity-80"
          >
            {t.assistant.viewInMemory}
          </Link>
        </div>
      )}

      {/* Explicit user confirmation card when require_confirmation is enabled */}
      {!isUser && suggestion && !isSuggestionDismissed && (
        <div className="max-w-[90%] sm:max-w-[82%] p-4 rounded-xl border border-blue-200 dark:border-blue-500/30 bg-blue-50/60 dark:bg-blue-950/25 space-y-3">
          <div className="flex items-start gap-2.5">
            <BookmarkPlus className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {t.assistant.memorySuggestionTitle}
              </p>
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                {suggestion.title}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {suggestion.content}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {suggestion.category} <span aria-hidden="true">·</span> {suggestion.importance}
              </p>
            </div>
          </div>

          {memoryActionError && (
            <p className="text-xs text-red-600 dark:text-red-400">{memoryActionError}</p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {isSuggestionSaved ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Check className="w-3.5 h-3.5" />
                {t.assistant.memorySuggestionSaved}
              </span>
            ) : (
              <>
                <button
                  type="button"
                  disabled={savingMemory}
                  onClick={handleConfirmMemory}
                  className="px-3 py-1.5 min-h-[34px] text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                >
                  {savingMemory ? t.common.saving : t.assistant.memorySuggestionConfirm}
                </button>
                <button
                  type="button"
                  disabled={savingMemory}
                  onClick={() => onDismissSuggestion?.(message.id)}
                  className="px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {t.assistant.memorySuggestionDismiss}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
