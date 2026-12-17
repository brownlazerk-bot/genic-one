import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import {
  BUILT_IN_MEMORY_CATEGORIES,
  type CreateMemoryInput,
  type MemoryImportance,
  type UserMemory,
} from '../../types/memory';

interface MemoryFormModalProps {
  open: boolean;
  editingMemory: UserMemory | null;
  existingCategories: string[];
  submitting: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onSubmit: (payload: CreateMemoryInput) => Promise<void>;
}

const CUSTOM_SENTINEL = '__custom__';

export function MemoryFormModal({
  open,
  editingMemory,
  existingCategories,
  submitting,
  errorMsg,
  onClose,
  onSubmit,
}: MemoryFormModalProps) {
  const { t } = useLanguage();

  const availableCategories = Array.from(
    new Set([...BUILT_IN_MEMORY_CATEGORIES, ...existingCategories])
  );

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>(
    BUILT_IN_MEMORY_CATEGORIES[0]
  );
  const [customCategory, setCustomCategory] = useState('');
  const [importance, setImportance] = useState<MemoryImportance>('medium');
  const [isActive, setIsActive] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLocalError(null);
    if (editingMemory) {
      setTitle(editingMemory.title);
      setContent(editingMemory.content);
      setImportance(editingMemory.importance);
      setIsActive(editingMemory.is_active);
      if (availableCategories.includes(editingMemory.category)) {
        setSelectedCategory(editingMemory.category);
        setCustomCategory('');
      } else {
        setSelectedCategory(CUSTOM_SENTINEL);
        setCustomCategory(editingMemory.category);
      }
    } else {
      setTitle('');
      setContent('');
      setSelectedCategory(BUILT_IN_MEMORY_CATEGORIES[0]);
      setCustomCategory('');
      setImportance('medium');
      setIsActive(true);
    }
  }, [open, editingMemory]);

  if (!open) return null;

  const getCategoryLabel = (cat: string) => {
    const map = t.memory.builtInCategories as Record<string, string>;
    return map[cat] || cat;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    const resolvedCategory =
      selectedCategory === CUSTOM_SENTINEL
        ? customCategory.trim()
        : selectedCategory;

    if (!trimmedTitle) {
      setLocalError(`${t.memory.titleLabel} is required.`);
      return;
    }
    if (!trimmedContent) {
      setLocalError(`${t.memory.contentLabel} is required.`);
      return;
    }
    if (!resolvedCategory) {
      setLocalError(`${t.memory.categoryLabel} is required.`);
      return;
    }

    await onSubmit({
      title: trimmedTitle,
      content: trimmedContent,
      category: resolvedCategory,
      importance,
      is_active: isActive,
      source: editingMemory ? editingMemory.source : 'manual',
    });
  };

  const combinedError = localError || errorMsg;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="memory-form-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <h2
            id="memory-form-title"
            className="font-display text-lg font-semibold text-slate-950 dark:text-white"
          >
            {editingMemory ? t.memory.editMemory : t.memory.addMemory}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.cancel}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
            {t.memory.privacyNotice}
          </p>

          <div className="space-y-1.5">
            <label
              htmlFor="memory-title"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              {t.memory.titleLabel}
            </label>
            <input
              id="memory-title"
              type="text"
              maxLength={120}
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.memory.titlePlaceholder}
              className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="memory-category"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.memory.categoryLabel}
              </label>
              <select
                id="memory-category"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {getCategoryLabel(cat)}
                  </option>
                ))}
                <option value={CUSTOM_SENTINEL}>{t.memory.customCategoryOption}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="memory-importance"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.memory.importanceLabel}
              </label>
              <select
                id="memory-importance"
                value={importance}
                onChange={(e) => setImportance(e.target.value as MemoryImportance)}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <option value="low">{t.memory.importanceLow}</option>
                <option value="medium">{t.memory.importanceMedium}</option>
                <option value="high">{t.memory.importanceHigh}</option>
              </select>
            </div>
          </div>

          {selectedCategory === CUSTOM_SENTINEL && (
            <div className="space-y-1.5">
              <label
                htmlFor="memory-custom-category"
                className="block text-sm font-medium text-slate-800 dark:text-slate-200"
              >
                {t.memory.customCategoryLabel}
              </label>
              <input
                id="memory-custom-category"
                type="text"
                maxLength={80}
                required
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder={t.memory.customCategoryPlaceholder}
                className="w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="memory-content"
              className="block text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              {t.memory.contentLabel}
            </label>
            <textarea
              id="memory-content"
              rows={4}
              maxLength={2000}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t.memory.contentPlaceholder}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 resize-y"
            />
          </div>

          <label className="flex items-start justify-between gap-4 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
            <div>
              <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {t.memory.activeToggleLabel}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.memory.activeToggleDesc}
              </p>
            </div>
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </label>

          {combinedError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
            >
              {combinedError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 min-h-[40px] text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 min-h-[40px] text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? t.common.saving : t.common.save}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
