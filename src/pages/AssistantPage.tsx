import {
  AlertCircle,
  Brain,
  PanelLeft,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ConfirmDeleteConversationDialog } from '../components/assistant/ConfirmDeleteConversationDialog';
import { ConversationSidebar } from '../components/assistant/ConversationSidebar';
import { MessageBubble } from '../components/assistant/MessageBubble';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  createConversation,
  deleteConversation,
  fetchConversationDetail,
  fetchConversations,
  renameConversation,
  streamAssistantMessage,
} from '../services/assistantService';
import { createMemory, fetchMemoryPreferences } from '../services/memoryService';
import type {
  AiConversation,
  AiMessage,
  MemorySuggestionCandidate,
} from '../types/assistant';

export function AssistantPage() {
  const { session } = useAuth();
  const { t } = useLanguage();

  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);

  const [loadingConversations, setLoadingConversations] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [streamingDraft, setStreamingDraft] = useState<string | null>(null);
  const [activeToolStatus, setActiveToolStatus] = useState<string | null>(null);

  const [composerText, setComposerText] = useState('');
  const [errorBanner, setErrorBanner] = useState<{
    message: string;
    retryUserMessageId?: string;
    retryContent?: string;
  } | null>(null);

  const [memoryEnabled, setMemoryEnabled] = useState<boolean>(true);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [deletingConversation, setDeletingConversation] =
    useState<AiConversation | null>(null);
  const [deletePending, setDeletePending] = useState(false);

  const [savedSuggestionIds, setSavedSuggestionIds] = useState<Set<string>>(
    () => new Set()
  );
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<Set<string>>(
    () => new Set()
  );

  const [searchParams, setSearchParams] = useSearchParams();
  const abortRef = useRef<AbortController | null>(null);
  const skipLoadForConversationIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const dispatchedMusicCmdKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const promptParam = searchParams.get('prompt');
    if (promptParam) {
      setComposerText(promptParam);
      const next = new URLSearchParams(searchParams);
      next.delete('prompt');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamingDraft, scrollToBottom]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const loadInitialData = useCallback(async () => {
    if (!session?.access_token) return;
    setLoadingConversations(true);
    try {
      const [convList, prefs] = await Promise.all([
        fetchConversations(session.access_token),
        fetchMemoryPreferences(session.access_token).catch(() => null),
      ]);
      setConversations(convList);
      if (prefs) {
        setMemoryEnabled(prefs.memory_enabled);
      }
      if (convList.length > 0 && !activeConversationId) {
        setActiveConversationId(convList[0].id);
      }
    } catch (err) {
      setErrorBanner({
        message:
          err instanceof Error ? err.message : 'Unable to load assistant workspace.',
      });
    } finally {
      setLoadingConversations(false);
    }
  }, [session?.access_token]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  const loadConversationMessages = useCallback(
    async (convId: string) => {
      if (!session?.access_token) return;
      setLoadingMessages(true);
      setErrorBanner(null);
      try {
        const detail = await fetchConversationDetail(session.access_token, convId);
        setMessages(detail.messages);
      } catch (err) {
        setErrorBanner({
          message:
            err instanceof Error ? err.message : 'Unable to load conversation messages.',
        });
      } finally {
        setLoadingMessages(false);
      }
    },
    [session?.access_token]
  );

  useEffect(() => {
    if (activeConversationId) {
      if (skipLoadForConversationIdRef.current === activeConversationId) {
        skipLoadForConversationIdRef.current = null;
        return;
      }
      loadConversationMessages(activeConversationId);
    } else {
      setMessages([]);
    }
  }, [activeConversationId, loadConversationMessages]);

  const handleNewChat = () => {
    if (sending) return;
    setActiveConversationId(null);
    setMessages([]);
    setErrorBanner(null);
    setStreamingDraft(null);
    setMobileHistoryOpen(false);
  };

  const handleSelectConversation = (id: string) => {
    if (sending) return;
    setActiveConversationId(id);
    setErrorBanner(null);
    setMobileHistoryOpen(false);
  };

  const handleRenameConversation = async (id: string, title: string) => {
    if (!session?.access_token) return;
    const updated = await renameConversation(session.access_token, id, title);
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? updated : c))
    );
  };

  const handleConfirmDeleteConversation = async () => {
    if (!session?.access_token || !deletingConversation) return;
    setDeletePending(true);
    try {
      await deleteConversation(session.access_token, deletingConversation.id);
      const remaining = conversations.filter((c) => c.id !== deletingConversation.id);
      setConversations(remaining);
      if (activeConversationId === deletingConversation.id) {
        setActiveConversationId(remaining[0]?.id || null);
      }
      setDeletingConversation(null);
    } catch (err) {
      setErrorBanner({
        message:
          err instanceof Error ? err.message : 'Unable to delete conversation.',
      });
      setDeletingConversation(null);
    } finally {
      setDeletePending(false);
    }
  };

  const executeSend = async (params: {
    text: string;
    retryMessageId?: string;
    trimAfterIndex?: number;
  }) => {
    if (!session?.access_token || sending) return;
    const trimmed = params.text.trim();
    if (!trimmed) return;

    setSending(true);
    setErrorBanner(null);
    setStreamingDraft('');

    try {
      let targetConversationId = activeConversationId;
      if (!targetConversationId) {
        const created = await createConversation(session.access_token);
        targetConversationId = created.id;
        skipLoadForConversationIdRef.current = created.id;
        setConversations((prev) => [created, ...prev]);
        setActiveConversationId(created.id);
      }

      const trimAfterIndex = params.trimAfterIndex;
      if (typeof trimAfterIndex === 'number') {
        setMessages((prev) => prev.slice(0, trimAfterIndex + 1));
      } else if (!params.retryMessageId) {
        setComposerText('');
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      let confirmedUserMsg: AiMessage | null = null;
      let accumulated = '';

      await streamAssistantMessage({
        accessToken: session.access_token,
        conversationId: targetConversationId,
        content: trimmed,
        retryMessageId: params.retryMessageId,
        signal: controller.signal,
        callbacks: {
          onStart: ({ userMessage, conversationTitle }) => {
            confirmedUserMsg = userMessage;
            setActiveToolStatus(null);
            setMessages((prev) => {
              const exists = prev.some((m) => m.id === userMessage.id);
              return exists ? prev : [...prev, userMessage];
            });
            setConversations((prev) =>
              prev.map((c) =>
                c.id === targetConversationId
                  ? {
                      ...c,
                      title: conversationTitle,
                      last_message_at: userMessage.created_at,
                    }
                  : c
              )
            );
          },
          onTool: ({ action }) => {
            setActiveToolStatus(action.summary);
            if (
              action.entityType === 'music' &&
              /playlist/i.test(action.tool)
            ) {
              window.dispatchEvent(new CustomEvent('genic:music-playlists-updated'));
            }
            if (action.entityType === 'browser') {
              window.dispatchEvent(new CustomEvent('genic:browser-actions-updated'));
            }
            if (action.entityType === 'goal') {
              window.dispatchEvent(new CustomEvent('genic:goals-updated'));
            }
            if (action.musicCommand) {
              const key = `${action.tool}:${action.summary}:${action.musicCommand.action}:${action.musicCommand.track?.video_id || ''}:${action.musicCommand.volumePercent ?? ''}:${action.musicCommand.positionMs ?? ''}`;
              if (!dispatchedMusicCmdKeysRef.current.has(key)) {
                dispatchedMusicCmdKeysRef.current.add(key);
                window.dispatchEvent(
                  new CustomEvent('genic:assistant-music-command', {
                    detail: action.musicCommand,
                  })
                );
              }
            }
          },
          onDelta: (chunk) => {
            setActiveToolStatus(null);
            accumulated += chunk;
            setStreamingDraft(accumulated);
          },
          onDone: ({ userMessage, assistantMessage, conversationTitle, productivityActions }) => {
            setActiveToolStatus(null);
            setStreamingDraft(null);
            let refreshPlaylists = false;
            let refreshBrowser = false;
            let refreshGoals = false;
            for (const act of productivityActions || []) {
              if (act.entityType === 'music' && /playlist/i.test(act.tool)) {
                refreshPlaylists = true;
              }
              if (act.entityType === 'browser') {
                refreshBrowser = true;
              }
              if (act.entityType === 'goal') {
                refreshGoals = true;
              }
              if (act.musicCommand) {
                const key = `${act.tool}:${act.summary}:${act.musicCommand.action}:${act.musicCommand.track?.video_id || ''}:${act.musicCommand.volumePercent ?? ''}:${act.musicCommand.positionMs ?? ''}`;
                if (!dispatchedMusicCmdKeysRef.current.has(key)) {
                  dispatchedMusicCmdKeysRef.current.add(key);
                  window.dispatchEvent(
                    new CustomEvent('genic:assistant-music-command', {
                      detail: act.musicCommand,
                    })
                  );
                }
              }
            }
            if (refreshPlaylists) {
              window.dispatchEvent(new CustomEvent('genic:music-playlists-updated'));
            }
            if (refreshBrowser) {
              window.dispatchEvent(new CustomEvent('genic:browser-actions-updated'));
            }
            if (refreshGoals) {
              window.dispatchEvent(new CustomEvent('genic:goals-updated'));
            }
            window.dispatchEvent(new CustomEvent('genic:activity-updated'));
            setMessages((prev) => {
              const withoutTemp = prev.some((m) => m.id === userMessage.id)
                ? prev
                : [...prev, userMessage];
              return [...withoutTemp, assistantMessage];
            });
            setConversations((prev) => {
              const updated = prev.map((c) =>
                c.id === targetConversationId
                  ? {
                      ...c,
                      title: conversationTitle,
                      last_message_at: assistantMessage.created_at,
                    }
                  : c
              );
              return updated.sort(
                (a, b) =>
                  new Date(b.last_message_at).getTime() -
                  new Date(a.last_message_at).getTime()
              );
            });
          },
          onError: ({ error, userMessage, conversationTitle }) => {
            setActiveToolStatus(null);
            setStreamingDraft(null);
            const fallbackUserMsg = userMessage || confirmedUserMsg;
            if (fallbackUserMsg) {
              setMessages((prev) => {
                const exists = prev.some((m) => m.id === fallbackUserMsg.id);
                return exists ? prev : [...prev, fallbackUserMsg];
              });
            }
            if (conversationTitle) {
              setConversations((prev) =>
                prev.map((c) =>
                  c.id === targetConversationId
                    ? { ...c, title: conversationTitle }
                    : c
                )
              );
            }
            setErrorBanner({
              message: error,
              retryUserMessageId: fallbackUserMsg?.id,
              retryContent: fallbackUserMsg?.content || trimmed,
            });
          },
        },
      });
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setStreamingDraft(null);
        setErrorBanner({
          message:
            err instanceof Error
              ? err.message
              : 'Unable to send message. Please try again.',
          retryContent: trimmed,
        });
      }
    } finally {
      setSending(false);
      setActiveToolStatus(null);
      setStreamingDraft(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await executeSend({ text: composerText });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!sending && composerText.trim()) {
        executeSend({ text: composerText });
      }
    }
  };

  const handleRetryBanner = async () => {
    if (!errorBanner) return;
    await executeSend({
      text: errorBanner.retryContent || composerText,
      retryMessageId: errorBanner.retryUserMessageId,
    });
  };

  const handleRetryAssistantMessage = async (assistantIndex: number) => {
    if (sending) return;
    // Find the preceding user message
    for (let i = assistantIndex - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        await executeSend({
          text: messages[i].content,
          retryMessageId: messages[i].id,
          trimAfterIndex: i,
        });
        return;
      }
    }
  };

  const handleSaveSuggestedMemory = async (
    messageId: string,
    candidate: MemorySuggestionCandidate
  ) => {
    if (!session?.access_token) return;
    await createMemory(session.access_token, {
      title: candidate.title,
      content: candidate.content,
      category: candidate.category,
      importance: candidate.importance,
      source: 'assistant_confirmed',
      is_active: true,
      confirmed: true,
    });
    setSavedSuggestionIds((prev) => {
      const next = new Set(prev);
      next.add(messageId);
      return next;
    });
  };

  const handleDismissSuggestion = (messageId: string) => {
    setDismissedSuggestionIds((prev) => {
      const next = new Set(prev);
      next.add(messageId);
      return next;
    });
  };

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) || null;

  const starters = [
    t.assistant.starter1,
    t.assistant.starter2,
    t.assistant.starter3,
  ];

  const lastAssistantIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return i;
    }
    return -1;
  })();

  return (
    <DashboardLayout pageTitle={t.assistant.pageTitle}>
      <div className="flex flex-col h-[calc(100vh-11rem)] min-h-[540px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0E1525] overflow-hidden">
        {/* Top Workspace Bar */}
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              aria-label={t.assistant.historyToggle}
              className="lg:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <PanelLeft className="w-4 h-4" />
              <span>{t.assistant.historyToggle}</span>
            </button>

            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-950 dark:text-white truncate">
                {activeConversation ? activeConversation.title : t.assistant.newChat}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {t.assistant.privacyNote}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/app/memory"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Brain className="w-3.5 h-3.5" />
              <span>
                {memoryEnabled
                  ? t.assistant.viewInMemory
                  : t.assistant.memoryDisabledTag}
              </span>
            </Link>
            <button
              type="button"
              onClick={handleNewChat}
              disabled={sending}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.assistant.newChat}</span>
            </button>
          </div>
        </div>

        {/* Split Body: History Sidebar + Active Chat */}
        <div className="flex-1 min-h-0 flex relative">
          {/* Desktop Conversation Sidebar */}
          <aside className="hidden lg:block w-68 shrink-0 border-r border-slate-200 dark:border-slate-800 h-full overflow-hidden">
            <ConversationSidebar
              conversations={conversations}
              activeId={activeConversationId}
              loading={loadingConversations}
              onSelect={handleSelectConversation}
              onNewChat={handleNewChat}
              onRename={handleRenameConversation}
              onRequestDelete={(conv) => setDeletingConversation(conv)}
            />
          </aside>

          {/* Mobile Conversation Drawer */}
          {mobileHistoryOpen && (
            <div className="fixed inset-0 z-50 lg:hidden flex">
              <div
                className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
                onClick={() => setMobileHistoryOpen(false)}
                aria-hidden="true"
              />
              <aside className="relative w-72 max-w-[85vw] h-full bg-white dark:bg-[#111827] border-r border-slate-200 dark:border-slate-800 flex flex-col z-10">
                <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {t.assistant.historyTitle}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileHistoryOpen(false)}
                    aria-label={t.common.cancel}
                    className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex-1 min-h-0">
                  <ConversationSidebar
                    conversations={conversations}
                    activeId={activeConversationId}
                    loading={loadingConversations}
                    onSelect={handleSelectConversation}
                    onNewChat={handleNewChat}
                    onRename={handleRenameConversation}
                    onRequestDelete={(conv) => setDeletingConversation(conv)}
                  />
                </div>
              </aside>
            </div>
          )}

          {/* Chat Thread & Composer */}
          <div className="flex-1 min-w-0 flex flex-col h-full">
            <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-5">
              {loadingMessages ? (
                <div className="space-y-4 max-w-2xl mx-auto">
                  <div className="h-14 w-2/3 ml-auto rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
                  <div className="h-24 w-4/5 rounded-xl bg-slate-200/70 dark:bg-slate-800 animate-pulse" />
                </div>
              ) : messages.length === 0 && streamingDraft === null ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-xl mx-auto py-8 space-y-6">
                  <div className="w-11 h-11 rounded-xl bg-slate-900 text-white dark:bg-blue-600/20 dark:text-blue-400 border border-slate-200 dark:border-blue-500/30 inline-flex items-center justify-center">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-950 dark:text-white">
                      {t.assistant.emptyTitle}
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {t.assistant.emptySubtitle}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 gap-2.5 w-full text-left">
                    {starters.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => executeSend({ text: prompt })}
                        disabled={sending}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-blue-500/40 dark:hover:border-blue-500/40 text-xs sm:text-sm text-slate-700 dark:text-slate-200 transition-colors cursor-pointer text-left"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-5 max-w-3xl mx-auto">
                  {messages.map((msg, idx) => (
                    <MessageBubble
                      key={msg.id}
                      message={msg}
                      canRetry={idx === lastAssistantIndex && !sending}
                      onRetry={() => handleRetryAssistantMessage(idx)}
                      onSaveSuggestedMemory={handleSaveSuggestedMemory}
                      savedSuggestionIds={savedSuggestionIds}
                      dismissedSuggestionIds={dismissedSuggestionIds}
                      onDismissSuggestion={handleDismissSuggestion}
                    />
                  ))}

                  {activeToolStatus && (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-blue-200 dark:border-blue-500/30 bg-blue-50/70 dark:bg-blue-950/30 text-xs text-blue-800 dark:text-blue-200">
                      <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                      <span>
                        {t.assistant.toolRunningLabel} {activeToolStatus}
                      </span>
                    </div>
                  )}

                  {streamingDraft !== null && (
                    <MessageBubble
                      message={{
                        id: 'streaming-draft',
                        conversation_id: activeConversationId || 'pending',
                        user_id: 'self',
                        role: 'assistant',
                        content: streamingDraft,
                        metadata: {},
                        created_at: new Date().toISOString(),
                      }}
                      isStreaming
                    />
                  )}
                </div>
              )}

              {errorBanner && (
                <div
                  role="alert"
                  className="max-w-3xl mx-auto p-4 rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">{t.assistant.errorBannerTitle}</p>
                      <p className="mt-0.5 leading-relaxed">{errorBanner.message}</p>
                    </div>
                  </div>
                  {(errorBanner.retryUserMessageId || errorBanner.retryContent) && (
                    <button
                      type="button"
                      onClick={handleRetryBanner}
                      disabled={sending}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-red-600 text-white hover:bg-red-700 text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t.assistant.retryAction}</span>
                    </button>
                  )}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="p-3.5 sm:p-4 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
            >
              <div className="max-w-3xl mx-auto space-y-2">
                <div className="flex items-end gap-2.5">
                  <textarea
                    rows={2}
                    maxLength={8000}
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={t.assistant.inputPlaceholder}
                    aria-label={t.assistant.inputPlaceholder}
                    disabled={sending}
                    className="flex-1 min-h-[48px] max-h-40 px-3.5 py-2.5 text-sm rounded-xl bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 resize-y disabled:opacity-60"
                  />
                  <button
                    type="submit"
                    disabled={sending || !composerText.trim()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[48px] rounded-xl bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span className="hidden sm:inline">
                      {sending ? t.assistant.sendingLabel : t.assistant.sendButton}
                    </span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-400 dark:text-slate-500 px-1">
                  {t.assistant.shiftEnterHint}
                </p>
              </div>
            </form>
          </div>
        </div>
      </div>

      <ConfirmDeleteConversationDialog
        conversation={deletingConversation}
        deleting={deletePending}
        onCancel={() => setDeletingConversation(null)}
        onConfirm={handleConfirmDeleteConversation}
      />
    </DashboardLayout>
  );
}
