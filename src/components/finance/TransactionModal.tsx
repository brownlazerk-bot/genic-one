import { Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import type {
  FinanceCategory,
  FinanceTransaction,
  PaymentMethod,
  SupportedCurrency,
} from '../../types/finance';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  getTodayYmdClient,
  SUPPORTED_CURRENCIES,
} from '../../utilities/financeFormat';

interface TransactionModalProps {
  initialKind: 'income' | 'expense';
  editingTransaction: FinanceTransaction | null;
  defaultCurrency: SupportedCurrency;
  timezone: string;
  customCategories: FinanceCategory[];
  onCreateCategory: (payload: {
    kind: 'income' | 'expense';
    name: string;
    is_work_default?: boolean;
    is_essential?: boolean;
  }) => Promise<FinanceCategory>;
  onSave: (
    payload: {
      kind: 'income' | 'expense';
      title: string;
      amount: number;
      currency: SupportedCurrency;
      category: string;
      source_or_payee: string;
      payment_method: PaymentMethod;
      is_work_expense: boolean;
      is_essential: boolean;
      status: 'completed' | 'expected';
      transaction_date: string;
      notes: string;
    },
    editingId?: string
  ) => Promise<void>;
  onClose: () => void;
}

export function TransactionModal({
  initialKind,
  editingTransaction,
  defaultCurrency,
  timezone,
  customCategories,
  onCreateCategory,
  onSave,
  onClose,
}: TransactionModalProps) {
  const { t } = useLanguage();

  const [kind, setKind] = useState<'income' | 'expense'>(
    editingTransaction?.kind || initialKind
  );
  const [title, setTitle] = useState(editingTransaction?.title || '');
  const [amount, setAmount] = useState(
    editingTransaction ? String(editingTransaction.amount) : ''
  );
  const [currency, setCurrency] = useState<SupportedCurrency>(
    (editingTransaction?.currency as SupportedCurrency) || defaultCurrency
  );
  const [category, setCategory] = useState(
    editingTransaction?.category ||
      (initialKind === 'income' ? DEFAULT_INCOME_CATEGORIES[0] : DEFAULT_EXPENSE_CATEGORIES[0])
  );
  const [sourceOrPayee, setSourceOrPayee] = useState(
    editingTransaction?.source_or_payee || ''
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    editingTransaction?.payment_method || 'mobile_money'
  );
  const [transactionDate, setTransactionDate] = useState(
    editingTransaction?.transaction_date || getTodayYmdClient(timezone)
  );
  const [status, setStatus] = useState<'completed' | 'expected'>(
    editingTransaction?.status || 'completed'
  );
  const [isWorkExpense, setIsWorkExpense] = useState(
    editingTransaction?.is_work_expense || false
  );
  const [isEssential, setIsEssential] = useState(
    editingTransaction?.is_essential || false
  );
  const [notes, setNotes] = useState(editingTransaction?.notes || '');

  const [addingCustomCat, setAddingCustomCat] = useState(false);
  const [customCatName, setCustomCatName] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const builtInCats =
    kind === 'income' ? DEFAULT_INCOME_CATEGORIES : DEFAULT_EXPENSE_CATEGORIES;
  const userKindCats = customCategories
    .filter((c) => c.kind === kind)
    .map((c) => c.name);
  const categoryOptions = Array.from(new Set([...builtInCats, ...userKindCats]));

  const handleKindChange = (nextKind: 'income' | 'expense') => {
    setKind(nextKind);
    const nextCats =
      nextKind === 'income' ? DEFAULT_INCOME_CATEGORIES : DEFAULT_EXPENSE_CATEGORIES;
    if (!nextCats.includes(category)) {
      setCategory(nextCats[0]);
    }
    if (nextKind === 'income') {
      setIsWorkExpense(false);
      setIsEssential(false);
    } else {
      setStatus('completed');
    }
  };

  const handleAddCategory = async () => {
    const clean = customCatName.trim();
    if (!clean) return;
    setSavingCat(true);
    setErrorMsg(null);
    try {
      const created = await onCreateCategory({
        kind,
        name: clean,
        is_work_default: kind === 'expense' ? isWorkExpense : false,
        is_essential: kind === 'expense' ? isEssential : false,
      });
      setCategory(created.name);
      setCustomCatName('');
      setAddingCustomCat(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSavingCat(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const parsedAmount = Number(amount);
    if (!title.trim()) {
      setErrorMsg(t.finance.titleLabel);
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg(`${t.finance.amountLabel} > 0`);
      return;
    }

    setSubmitting(true);
    try {
      await onSave(
        {
          kind,
          title: title.trim(),
          amount: parsedAmount,
          currency,
          category,
          source_or_payee: sourceOrPayee.trim(),
          payment_method: paymentMethod,
          is_work_expense: kind === 'expense' ? isWorkExpense : false,
          is_essential: kind === 'expense' ? isEssential : false,
          status: kind === 'income' ? status : 'completed',
          transaction_date: transactionDate,
          notes: notes.trim(),
        },
        editingTransaction?.id
      );
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            {editingTransaction
              ? t.finance.editAction
              : kind === 'income'
                ? t.finance.addIncome
                : t.finance.addExpense}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.cancel}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Income / Expense Switch */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => handleKindChange('income')}
            className={
              kind === 'income'
                ? 'py-2 rounded-md text-xs font-semibold bg-emerald-600 text-white cursor-pointer'
                : 'py-2 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer'
            }
          >
            {t.finance.filterIncomeOnly}
          </button>
          <button
            type="button"
            onClick={() => handleKindChange('expense')}
            className={
              kind === 'expense'
                ? 'py-2 rounded-md text-xs font-semibold bg-red-600 text-white cursor-pointer'
                : 'py-2 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer'
            }
          >
            {t.finance.filterExpensesOnly}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.finance.titleLabel}
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  kind === 'income'
                    ? t.finance.incomeTitlePlaceholder
                    : t.finance.expenseTitlePlaceholder
                }
                className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.finance.amountLabel}
              </label>
              <input
                type="number"
                required
                min="0.01"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.finance.currencyLabel}
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.categoryLabel}
                </label>
                <button
                  type="button"
                  onClick={() => setAddingCustomCat((prev) => !prev)}
                  className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {t.finance.addCustomCategory}
                </button>
              </div>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.finance.dateLabel}
              </label>
              <input
                type="date"
                required
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 text-sm font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            {addingCustomCat && (
              <div className="sm:col-span-2 flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60">
                <input
                  type="text"
                  maxLength={60}
                  value={customCatName}
                  onChange={(e) => setCustomCatName(e.target.value)}
                  placeholder={t.finance.customCategoryLabel}
                  className="flex-1 min-h-[36px] px-3 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={savingCat || !customCatName.trim()}
                  onClick={handleAddCategory}
                  className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.finance.saveAction}</span>
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.finance.sourceOrPayeeLabel}
              </label>
              <input
                type="text"
                maxLength={120}
                value={sourceOrPayee}
                onChange={(e) => setSourceOrPayee(e.target.value)}
                placeholder={t.finance.sourceOrPayeePlaceholder}
                className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.finance.paymentMethodLabel}
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="mobile_money">{t.finance.methodMobileMoney}</option>
                <option value="cash">{t.finance.methodCash}</option>
                <option value="bank">{t.finance.methodBank}</option>
                <option value="card">{t.finance.methodCard}</option>
                <option value="other">{t.finance.methodOther}</option>
              </select>
            </div>

            {kind === 'income' && (
              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.statusLabel}
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'completed' | 'expected')}
                  className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="completed">{t.finance.statusCompleted}</option>
                  <option value="expected">{t.finance.statusExpected}</option>
                </select>
              </div>
            )}

            {kind === 'expense' && (
              <div className="sm:col-span-2 space-y-2.5 pt-1">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isWorkExpense}
                    onChange={(e) => setIsWorkExpense(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    {t.finance.isWorkExpenseLabel}
                  </span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isEssential}
                    onChange={(e) => setIsEssential(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    {t.finance.isEssentialLabel}
                  </span>
                </label>
              </div>
            )}

            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.finance.notesLabel}
              </label>
              <textarea
                rows={2}
                maxLength={2000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs text-red-600 dark:text-red-400" role="alert">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 min-h-[40px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {submitting ? t.common.saving : t.finance.saveAction}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
