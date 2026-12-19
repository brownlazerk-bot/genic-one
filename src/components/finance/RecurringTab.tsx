import { Pause, Play, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import type {
  EnrichedSavingsGoal,
  PaymentMethod,
  RecurringFinancialItem,
  SupportedCurrency,
} from '../../types/finance';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  formatCurrency,
  getTodayYmdClient,
} from '../../utilities/financeFormat';

interface RecurringTabProps {
  currency: SupportedCurrency;
  timezone: string;
  items: RecurringFinancialItem[];
  goals: EnrichedSavingsGoal[];
  onCreate: (payload: {
    kind: RecurringFinancialItem['kind'];
    title: string;
    amount: number;
    currency: SupportedCurrency;
    category: string;
    payment_method: PaymentMethod;
    is_work_expense: boolean;
    is_essential: boolean;
    goal_id: string | null;
    frequency: RecurringFinancialItem['frequency'];
    interval_count: number;
    next_due_date: string;
    reminder_days_before: number;
    auto_create_transaction: boolean;
  }) => Promise<void>;
  onUpdateStatus: (
    itemId: string,
    status: RecurringFinancialItem['status']
  ) => Promise<void>;
  onDelete: (itemId: string) => Promise<void>;
  onProcessDue: () => Promise<void>;
}

export function RecurringTab({
  currency,
  timezone,
  items,
  goals,
  onCreate,
  onUpdateStatus,
  onDelete,
  onProcessDue,
}: RecurringTabProps) {
  const { t } = useLanguage();

  const [modalOpen, setModalOpen] = useState(false);
  const [kind, setKind] = useState<RecurringFinancialItem['kind']>('bill');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string>(DEFAULT_EXPENSE_CATEGORIES[2]); // Rent
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('mobile_money');
  const [isWorkExpense, setIsWorkExpense] = useState(false);
  const [isEssential, setIsEssential] = useState(true);
  const [goalId, setGoalId] = useState<string>('');
  const [frequency, setFrequency] = useState<RecurringFinancialItem['frequency']>('monthly');
  const [intervalCount, setIntervalCount] = useState('1');
  const [nextDueDate, setNextDueDate] = useState(getTodayYmdClient(timezone));
  const [reminderDays, setReminderDays] = useState('2');
  const [autoCreate, setAutoCreate] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const kindLabel = (k: RecurringFinancialItem['kind']) => {
    switch (k) {
      case 'income':
        return t.finance.recurringIncome;
      case 'expense':
        return t.finance.recurringExpense;
      case 'bill':
        return t.finance.recurringBill;
      case 'subscription':
        return t.finance.recurringSubscription;
      case 'savings_contribution':
        return t.finance.recurringSavings;
    }
  };

  const freqLabel = (f: RecurringFinancialItem['frequency'], count: number) => {
    const base =
      f === 'daily'
        ? t.finance.freqDaily
        : f === 'weekly'
          ? t.finance.freqWeekly
          : f === 'monthly'
            ? t.finance.freqMonthly
            : f === 'yearly'
              ? t.finance.freqYearly
              : t.finance.freqCustom;
    return count > 1 ? `${base} (×${count})` : base;
  };

  const handleKindSwitch = (next: RecurringFinancialItem['kind']) => {
    setKind(next);
    if (next === 'income') setCategory(DEFAULT_INCOME_CATEGORIES[0]);
    else if (next === 'savings_contribution') setCategory('Savings contribution');
    else setCategory(DEFAULT_EXPENSE_CATEGORIES[0]);
  };

  const handleProcess = async () => {
    setProcessing(true);
    try {
      await onProcessDue();
    } finally {
      setProcessing(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const val = Number(amount);
    if (!title.trim() || !Number.isFinite(val) || val <= 0) {
      setErrorMsg(`${t.finance.amountLabel} > 0`);
      return;
    }
    setSubmitting(true);
    try {
      await onCreate({
        kind,
        title: title.trim(),
        amount: val,
        currency,
        category,
        payment_method: paymentMethod,
        is_work_expense: kind === 'expense' || kind === 'bill' ? isWorkExpense : false,
        is_essential: kind !== 'income' ? isEssential : false,
        goal_id: kind === 'savings_contribution' && goalId ? goalId : null,
        frequency,
        interval_count: Math.max(1, Math.min(365, Number(intervalCount) || 1)),
        next_due_date: nextDueDate,
        reminder_days_before: Math.max(0, Math.min(30, Number(reminderDays) || 2)),
        auto_create_transaction: autoCreate,
      });
      setModalOpen(false);
      setTitle('');
      setAmount('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
          {t.finance.upcomingBillsTitle}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={processing}
            onClick={handleProcess}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${processing ? 'animate-spin' : ''}`} />
            <span>{t.finance.processDueNow}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTitle('');
              setAmount('');
              setErrorMsg(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.finance.addRecurring}</span>
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center text-sm text-slate-500 dark:text-slate-400">
          {t.finance.emptyRecurring}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          {items.map((item) => {
            const isIncome = item.kind === 'income';
            const statusText =
              item.status === 'active'
                ? t.finance.recurringActive
                : item.status === 'paused'
                  ? t.finance.recurringPaused
                  : t.finance.recurringCancelled;

            return (
              <div
                key={item.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-950 dark:text-white">
                      {item.title}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      · {kindLabel(item.kind)} · {freqLabel(item.frequency, item.interval_count)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.finance.nextDueDateLabel}:{' '}
                    <span className="font-mono text-slate-700 dark:text-slate-300">
                      {item.next_due_date}
                    </span>{' '}
                    · {item.category} · {statusText}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span
                    className={
                      isIncome
                        ? 'font-mono tabular-nums text-sm font-semibold text-emerald-700 dark:text-emerald-400'
                        : 'font-mono tabular-nums text-sm font-semibold text-slate-950 dark:text-white'
                    }
                  >
                    {isIncome ? '+' : ''}
                    {formatCurrency(item.amount, item.currency)}
                  </span>

                  <div className="flex items-center gap-1">
                    {item.status !== 'cancelled' && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateStatus(item.id, item.status === 'paused' ? 'active' : 'paused')
                        }
                        title={item.status === 'paused' ? t.finance.goalResume : t.finance.goalPause}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {item.status === 'paused' ? (
                          <Play className="w-4 h-4" />
                        ) : (
                          <Pause className="w-4 h-4" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDelete(item.id)}
                      aria-label={t.finance.deleteAction}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Recurring Item Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                {t.finance.addRecurring}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.recurringKindLabel}
                  </label>
                  <select
                    value={kind}
                    onChange={(e) =>
                      handleKindSwitch(e.target.value as RecurringFinancialItem['kind'])
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  >
                    <option value="bill">{t.finance.recurringBill}</option>
                    <option value="subscription">{t.finance.recurringSubscription}</option>
                    <option value="expense">{t.finance.recurringExpense}</option>
                    <option value="income">{t.finance.recurringIncome}</option>
                    <option value="savings_contribution">{t.finance.recurringSavings}</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.amountLabel} ({currency})
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>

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
                    placeholder={t.finance.recurringTitlePlaceholder}
                    className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>

                {kind === 'savings_contribution' && goals.length > 0 ? (
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t.finance.goalNameLabel}
                    </label>
                    <select
                      value={goalId}
                      onChange={(e) => setGoalId(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">--</option>
                      {goals.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name} ({g.currency})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      {t.finance.categoryLabel}
                    </label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    >
                      {(kind === 'income'
                        ? DEFAULT_INCOME_CATEGORIES
                        : DEFAULT_EXPENSE_CATEGORIES
                      ).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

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

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.frequencyLabel}
                  </label>
                  <select
                    value={frequency}
                    onChange={(e) =>
                      setFrequency(e.target.value as RecurringFinancialItem['frequency'])
                    }
                    className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  >
                    <option value="daily">{t.finance.freqDaily}</option>
                    <option value="weekly">{t.finance.freqWeekly}</option>
                    <option value="monthly">{t.finance.freqMonthly}</option>
                    <option value="yearly">{t.finance.freqYearly}</option>
                    <option value="custom">{t.finance.freqCustom}</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.intervalLabel}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={intervalCount}
                    onChange={(e) => setIntervalCount(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.nextDueDateLabel}
                  </label>
                  <input
                    type="date"
                    required
                    value={nextDueDate}
                    onChange={(e) => setNextDueDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.reminderDaysBeforeLabel}
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={reminderDays}
                    onChange={(e) => setReminderDays(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoCreate}
                    onChange={(e) => setAutoCreate(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    {t.finance.autoCreateLabel}
                  </span>
                </label>

                {(kind === 'expense' || kind === 'bill') && (
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isWorkExpense}
                      onChange={(e) => setIsWorkExpense(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <span className="text-xs text-slate-700 dark:text-slate-300">
                      {t.finance.isWorkExpenseLabel}
                    </span>
                  </label>
                )}

                {kind !== 'income' && (
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isEssential}
                      onChange={(e) => setIsEssential(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                    />
                    <span className="text-xs text-slate-700 dark:text-slate-300">
                      {t.finance.isEssentialLabel}
                    </span>
                  </label>
                )}
              </div>

              {errorMsg && (
                <p className="text-xs text-red-600 dark:text-red-400" role="alert">
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 min-h-[38px] rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? t.common.saving : t.finance.saveAction}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
