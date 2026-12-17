import {
  Eye,
  Pencil,
  Plus,
  Power,
  Search,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConfirmDeleteDialog } from '../components/memory/ConfirmDeleteDialog';
import { MemoryConsentPanel } from '../components/memory/MemoryConsentPanel';
import { MemoryDetailModal } from '../components/memory/MemoryDetailModal';
import { MemoryFormModal } from '../components/memory/MemoryFormModal';
import { PersonalizationPanel } from '../components/memory/PersonalizationPanel';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  createMemory,
  deleteMemory,
  fetchMemories,
  fetchMemoryPreferences,
  updateMemory,
  updateMemoryPreferences,
} from '../services/memoryService';
import {
  BUILT_IN_MEMORY_CATEGORIES,
  type CreateMemoryInput,
  type MemoryPreferences,
  type MemoryPreferencesUpdateInput,
  type MemoryStats,
  type UserMemory,
} from '../types/memory';
import { cn } from '../utilities/cn';

type MemoryTab = 'memories' | 'consent' | 'personalization';

export function MemoryPage() {
  const { session } = useAuth();
  const { t } = useLanguage();

  const [activeTab, setActiveTab] = useState<MemoryTab>('memories');
  const [memories, setMemories] = useState<UserMemory[]>([]);
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [stats, setStats] = useState<MemoryStats>({
    total: 0,
    active: 0,
    inactive: 0,
  });
  const [preferences, setPreferences] = useState<MemoryPreferences | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'true' | 'false'>('all');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<UserMemory | null>(null);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [detailMemory, setDetailMemory] = useState<UserMemory | null>(null);
  const [deletingMemory, setDeletingMemory] = useState<UserMemory | null>(null);
  const [deletePending, setDeletePending] = useState(false);

  const [consentSaving, setConsentSaving] = useState(false);
  const [consentStatus, setConsentStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const [memRes, prefRes] = await Promise.all([
        fetchMemories(session.access_token, {
          search: searchQuery,
          category: selectedCategory,
          active: statusFilter,
        }),
        fetchMemoryPreferences(session.access_token),
      ]);
      setMemories(memRes.memories);
      setCustomCategories(memRes.categories);
      setStats(memRes.stats);
      setPreferences(prefRes);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load memory data.');
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, searchQuery, selectedCategory, statusFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadData]);

  const allCategoryOptions = useMemo(() => {
    return Array.from(
      new Set([...BUILT_IN_MEMORY_CATEGORIES, ...customCategories])
    );
  }, [customCategories]);

  const getCategoryDisplay = (cat: string) => {
    const map = t.memory.builtInCategories as Record<string, string>;
    return map[cat] || cat;
  };

  const getImportanceDisplay = (imp: UserMemory['importance']) => {
    return {
      low: t.memory.importanceLow,
      medium: t.memory.importanceMedium,
      high: t.memory.importanceHigh,
    }[imp];
  };

  const handleOpenCreate = () => {
    setEditingMemory(null);
    setFormError(null);
    setFormModalOpen(true);
  };

  const handleOpenEdit = (memory: UserMemory) => {
    setDetailMemory(null);
    setEditingMemory(memory);
    setFormError(null);
    setFormModalOpen(true);
  };

  const handleFormSubmit = async (payload: CreateMemoryInput) => {
    if (!session?.access_token) return;
    setFormSubmitting(true);
    setFormError(null);
    try {
      if (editingMemory) {
        await updateMemory(session.access_token, editingMemory.id, {
          title: payload.title,
          content: payload.content,
          category: payload.category,
          importance: payload.importance,
          is_active: payload.is_active,
        });
      } else {
        await createMemory(session.access_token, payload);
      }
      setFormModalOpen(false);
      setEditingMemory(null);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save memory.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleToggleActive = async (memory: UserMemory) => {
    if (!session?.access_token) return;
    try {
      const updated = await updateMemory(session.access_token, memory.id, {
        is_active: !memory.is_active,
      });
      if (detailMemory?.id === memory.id) {
        setDetailMemory(updated);
      }
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update memory.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!session?.access_token || !deletingMemory) return;
    setDeletePending(true);
    try {
      await deleteMemory(session.access_token, deletingMemory.id);
      if (detailMemory?.id === deletingMemory.id) {
        setDetailMemory(null);
      }
      setDeletingMemory(null);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete memory.');
      setDeletingMemory(null);
    } finally {
      setDeletePending(false);
    }
  };

  const handleUpdateConsent = async (patch: MemoryPreferencesUpdateInput) => {
    if (!session?.access_token) return;
    setConsentSaving(true);
    setConsentStatus(null);
    try {
      const updated = await updateMemoryPreferences(session.access_token, patch);
      setPreferences(updated);
      setConsentStatus({ type: 'success', text: t.memory.consentSaved });
    } catch (err) {
      setConsentStatus({
        type: 'error',
        text: err instanceof Error ? err.message : t.settings.saveError,
      });
    } finally {
      setConsentSaving(false);
    }
  };

  const memoryEnabled = preferences?.memory_enabled ?? true;
  const hasFilters =
    Boolean(searchQuery.trim()) ||
    selectedCategory !== 'all' ||
    statusFilter !== 'all';

  return (
    <DashboardLayout pageTitle={t.memory.pageTitle}>
      <div className="space-y-8">
        {/* Header & Primary Action */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              GENIC <span aria-hidden="true">·</span> {t.memory.phaseLabel}
            </p>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
              {t.memory.pageTitle}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              {t.memory.subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={handleOpenCreate}
            disabled={!memoryEnabled}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{t.memory.addMemory}</span>
          </button>
        </section>

        {/* Overview Metrics Strip (real database counts with tabular numerals) */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.memory.totalActiveLabel}
            </p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
              {stats.active}
            </p>
          </div>

          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.memory.totalStoredLabel}
            </p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
              {stats.total}
            </p>
          </div>

          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.memory.categoriesCountLabel}
            </p>
            <p className="font-mono text-2xl font-semibold tabular-nums text-slate-950 dark:text-white">
              {customCategories.length}
            </p>
          </div>

          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.memory.consentStateLabel}
            </p>
            <p className="font-display text-lg font-semibold text-slate-950 dark:text-white">
              {memoryEnabled
                ? t.memory.consentEnabledValue
                : t.memory.consentPausedValue}
            </p>
          </div>
        </section>

        {/* Sub-navigation Tabs */}
        <div
          role="tablist"
          aria-label="Memory workspace sections"
          className="inline-flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80"
        >
          {(
            [
              { id: 'memories', label: t.memory.tabMemories },
              { id: 'consent', label: t.memory.tabConsent },
              { id: 'personalization', label: t.memory.tabPersonalization },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'px-3.5 py-2 min-h-[36px] text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer',
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {!memoryEnabled && (
          <div
            role="status"
            className="p-4 rounded-xl border border-amber-300/80 dark:border-amber-500/30 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 leading-relaxed"
          >
            {t.memory.memoryDisabledBanner}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-4 rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
          >
            {errorMsg}
          </div>
        )}

        {/* TAB 1: Saved Memories */}
        {activeTab === 'memories' && (
          <div className="space-y-6">
            {/* Search & Filters */}
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.memory.searchPlaceholder}
                  aria-label={t.memory.searchPlaceholder}
                  className="w-full min-h-[42px] pl-10 pr-4 py-2 text-sm rounded-lg bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                />
              </div>

              <select
                aria-label={t.memory.categoryLabel}
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-[#111827] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <option value="all">{t.memory.allCategories}</option>
                {allCategoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {getCategoryDisplay(cat)}
                  </option>
                ))}
              </select>

              <div
                role="group"
                aria-label="Filter by status"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 shrink-0"
              >
                {(
                  [
                    { value: 'all', label: t.memory.statusAll },
                    { value: 'true', label: t.memory.statusActive },
                    { value: 'false', label: t.memory.statusInactive },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStatusFilter(opt.value)}
                    className={cn(
                      'px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer',
                      statusFilter === opt.value
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Memory List / Empty / Loading States */}
            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-40 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse"
                  />
                ))}
              </div>
            ) : memories.length === 0 ? (
              <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center space-y-4">
                <div className="space-y-1.5 max-w-md mx-auto">
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {hasFilters ? t.memory.emptySearchTitle : t.memory.emptyTitle}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    {hasFilters
                      ? t.memory.emptySearchDescription
                      : t.memory.emptyDescription}
                  </p>
                </div>
                {!hasFilters && memoryEnabled && (
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t.memory.addMemory}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {memories.map((memory) => (
                  <article
                    key={memory.id}
                    className={cn(
                      'p-6 rounded-xl border bg-white dark:bg-[#111827] flex flex-col justify-between gap-4 transition-colors',
                      memory.is_active
                        ? 'border-slate-200 dark:border-slate-800'
                        : 'border-slate-200/70 dark:border-slate-800/60 opacity-75'
                    )}
                  >
                    <div className="space-y-2.5">
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                        <span>{getCategoryDisplay(memory.category)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{getImportanceDisplay(memory.importance)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {memory.is_active
                            ? t.memory.statusActiveText
                            : t.memory.statusPausedText}
                        </span>
                      </div>

                      <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white leading-snug">
                        {memory.title}
                      </h3>

                      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                        {memory.content}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                      <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {new Date(memory.updated_at).toLocaleDateString()}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailMemory(memory)}
                          title={t.memory.tabMemories}
                          aria-label={`View ${memory.title}`}
                          className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(memory)}
                          title={
                            memory.is_active
                              ? t.memory.deactivateAction
                              : t.memory.activateAction
                          }
                          aria-label={
                            memory.is_active
                              ? `${t.memory.deactivateAction} ${memory.title}`
                              : `${t.memory.activateAction} ${memory.title}`
                          }
                          className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Power className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(memory)}
                          title={t.memory.editMemory}
                          aria-label={`${t.memory.editMemory} ${memory.title}`}
                          className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingMemory(memory)}
                          title={t.memory.deleteMemory}
                          aria-label={`${t.memory.deleteMemory} ${memory.title}`}
                          className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-2">
              {t.memory.futureIntegrationNote}
            </p>
          </div>
        )}

        {/* TAB 2: Privacy & Consent */}
        {activeTab === 'consent' && (
          <MemoryConsentPanel
            preferences={preferences}
            saving={consentSaving}
            statusMessage={consentStatus}
            onUpdate={handleUpdateConsent}
          />
        )}

        {/* TAB 3: Personalization */}
        {activeTab === 'personalization' && <PersonalizationPanel />}
      </div>

      <MemoryFormModal
        open={formModalOpen}
        editingMemory={editingMemory}
        existingCategories={customCategories}
        submitting={formSubmitting}
        errorMsg={formError}
        onClose={() => {
          setFormModalOpen(false);
          setEditingMemory(null);
        }}
        onSubmit={handleFormSubmit}
      />

      <MemoryDetailModal
        memory={detailMemory}
        onClose={() => setDetailMemory(null)}
        onEdit={handleOpenEdit}
        onToggleActive={handleToggleActive}
        onRequestDelete={(mem) => setDeletingMemory(mem)}
      />

      <ConfirmDeleteDialog
        memory={deletingMemory}
        deleting={deletePending}
        onCancel={() => setDeletingMemory(null)}
        onConfirm={handleConfirmDelete}
      />
    </DashboardLayout>
  );
}
