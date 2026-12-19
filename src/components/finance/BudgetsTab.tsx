import { Edit3, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import type {
  FinanceBudgetStatus,
  FinanceCategory,
  FinanceDashboardReport,
  SupportedCurrency,
} from '../../types/finance';
import { DEFAULT_EXPENSE_CATEGORIES, formatCurrency } from '../../utilities/financeFormat';

interface BudgetsTabProps {
  currency: SupportedCurrency;
  budgets: FinanceBudgetStatus[];
  budgetTotals: FinanceDashboardReport['budgetTotals'];
  smartPlan: FinanceDashboardReport['smartVariableIncomePlan'];
  customCategories: FinanceCategory[];
  onSaveBudget: (payload: {
    category: string;
    period_type: 'monthly' | 'weekly';
    amount: number;
    currency: SupportedCurrency;
    carry_forward: boolean;
    alert_threshold_pct: number;
    notes: string;
  }) => Promise<void>;
  onDeleteBudget: (budgetId: string) => Promise<void>;
}

export function BudgetsTab({
  currency,
  budgets,
  budgetTotals,
  smartPlan,
  customCategories,
  onSaveBudget,
  onDeleteBudget,
}: BudgetsTabProps) {
  const { t } = useLanguage();

  const [periodFilter, setPeriodFilter] = useState<'all' | 'monthly' | 'weekly'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [category, setCategory] = useState<string>(DEFAULT_EXPENSE_CATEGORIES[0]);
  const [periodType, setPeriodType] = useState<'monthly' | 'weekly'>('monthly');
  const [amount, setAmount] = useState('');
  const [carryForward, setCarryForward] = useState(false);
  const [thresholdPct, setThresholdPct] = useState('80');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const expenseCategories = Array.from(
    new Set([
      ...DEFAULT_EXPENSE_CATEGORIES,
      ...customCategories.filter((c) => c.kind === 'expense').map((c) => c.name),
    ])
  );

  const visibleBudgets = budgets.filter((b) =>
    periodFilter === 'all' ? true : b.period_type === periodFilter
  );

  const openCreateModal = () => {
    setCategory(expenseCategories[0]);
    setPeriodType('monthly');
    setAmount('');
    setCarryForward(false);
    setThresholdPct('80');
    setNotes('');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEditModal = (b: FinanceBudgetStatus) => {
    setCategory(b.category);
    setPeriodType(b.period_type);
    setAmount(String(b.base_amount));
    setCarryForward(b.carry_forward_enabled);
    setThresholdPct(String(b.alert_threshold_pct));
    setNotes(b.notes || '');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const val = Number(amount);
    if (!Number.isFinite(val) || val <= 0) {
      setErrorMsg(`${t.finance.budgetLimitLabel} > 0`);
      return;
    }
    setSubmitting(true);
    try {
      await onSaveBudget({
        category,
        period_type: periodType,
        amount: val,
        currency,
        carry_forward: carryForward,
        alert_threshold_pct: Math.min(100, Math.max(10, Number(thresholdPct) || 80)),
        notes: notes.trim(),
      });
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Totals + Smart Variable-Income Plan */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.finance.budgetProgressTitle}
            </h3>
            <span className="font-mono text-xs tabular-nums font-semibold text-slate-700 dark:text-slate-300">
              {budgetTotals.percentUsed}%
            </span>
          </div>

          <div className="h-2.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              style={{ width: `${Math.min(100, Math.max(0, budgetTotals.percentUsed))}%` }}
              className={
                budgetTotals.percentUsed > 100
                  ? 'h-full bg-red-600'
                  : budgetTotals.percentUsed >= 80
                    ? 'h-full bg-amber-500'
                    : 'h-full bg-emerald-600'
              }
            />
          </div>

          <dl className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {t.finance.budgetEffectiveLimit}
              </dt>
              <dd className="text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                {formatCurrency(budgetTotals.totalPlanned, currency)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {t.finance.budgetActualSpent}
              </dt>
              <dd className="text-sm font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-0.5">
                {formatCurrency(budgetTotals.totalActual, currency)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500 dark:text-slate-400">
                {t.finance.budgetRemaining}
              </dt>
              <dd
                className={
                  budgetTotals.totalRemaining < 0
                    ? 'text-sm font-mono tabular-nums font-semibold text-red-600 dark:text-red-400 mt-0.5'
                    : 'text-sm font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5'
                }
              >
                {formatCurrency(budgetTotals.totalRemaining, currency)}
              </dd>
            </div>
          </dl>
        </section>

        {/* Dynamic Variable-Income Plan */}
        <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.finance.variableIncomePlanTitle}
              </h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatCurrency(smartPlan.basisNetIncome, currency)}
            </span>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.finance.essentialsFloor}
              </dt>
              <dd className="text-xs font-mono tabular-nums font-semibold text-slate-900 dark:text-white mt-1">
                {formatCurrency(smartPlan.essentialsBudgetTarget, currency)}
              </dd>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.finance.recommendedSavings}
              </dt>
              <dd className="text-xs font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 mt-1">
                {formatCurrency(smartPlan.recommendedSavingsAllocation, currency)}
              </dd>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.finance.recommendedDebt}
              </dt>
              <dd className="text-xs font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 mt-1">
                {formatCurrency(smartPlan.recommendedDebtAllocation, currency)}
              </dd>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
              <dt className="text-[11px] text-slate-500 dark:text-slate-400">
                {t.finance.flexibleAllowance}
              </dt>
              <dd className="text-xs font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400 mt-1">
                {formatCurrency(smartPlan.flexiblePersonalAllowance, currency)}
              </dd>
            </div>
          </dl>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {smartPlan.incomeVariabilityNote}
          </p>
        </section>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(['all', 'monthly', 'weekly'] as const).map((pf) => (
            <button
              key={pf}
              type="button"
              onClick={() => setPeriodFilter(pf)}
              className={
                periodFilter === pf
                  ? 'px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold bg-slate-900 text-white dark:bg-blue-600/20 dark:text-blue-300 border border-slate-900 dark:border-blue-500/40 cursor-pointer'
                  : 'px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 cursor-pointer'
              }
            >
              {pf === 'all'
                ? t.finance.filterAllKinds
                : pf === 'monthly'
                  ? t.finance.budgetMonthly
                  : t.finance.budgetWeekly}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t.finance.addBudget}</span>
        </button>
      </div>

      {/* Category Budget Cards */}
      {visibleBudgets.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center text-sm text-slate-500 dark:text-slate-400">
          {t.finance.emptyBudgets}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleBudgets.map((b) => {
            const statusText =
              b.status === 'exceeded'
                ? t.finance.budgetExceeded
                : b.status === 'approaching_limit'
                  ? t.finance.budgetApproaching
                  : t.finance.budgetOnTrack;
            const statusColor =
              b.status === 'exceeded'
                ? 'text-red-600 dark:text-red-400'
                : b.status === 'approaching_limit'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400';

            return (
              <article
                key={b.id}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                        {b.category}
                      </h4>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {b.period_type === 'weekly' ? t.finance.budgetWeekly : t.finance.budgetMonthly}
                      </span>
                    </div>
                    <p className={`text-xs font-medium mt-0.5 ${statusColor}`}>
                      {statusText} · <span className="font-mono tabular-nums">{b.percent_used}%</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditModal(b)}
                      aria-label={t.finance.editAction}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBudget(b.id)}
                      aria-label={t.finance.deleteAction}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="h-2 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, Math.max(0, b.percent_used))}%` }}
                    className={
                      b.status === 'exceeded'
                        ? 'h-full bg-red-600'
                        : b.status === 'approaching_limit'
                          ? 'h-full bg-amber-500'
                          : 'h-full bg-emerald-600'
                    }
                  />
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {t.finance.budgetActualSpent}:{' '}
                    <strong className="text-slate-950 dark:text-white">
                      {formatCurrency(b.actual_spent, b.currency)}
                    </strong>{' '}
                    / {formatCurrency(b.effective_limit, b.currency)}
                  </span>
                  <span
                    className={
                      b.remaining < 0
                        ? 'font-mono tabular-nums font-semibold text-red-600 dark:text-red-400'
                        : 'font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400'
                    }
                  >
                    {t.finance.budgetRemaining}: {formatCurrency(b.remaining, b.currency)}
                  </span>
                </div>

                {b.carry_forward_added > 0 && (
                  <p className="text-[11px] text-blue-700 dark:text-blue-400 font-mono tabular-nums">
                    +{formatCurrency(b.carry_forward_added, b.currency)} {t.finance.budgetCarryForwardNote}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Create / Edit Budget Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                {t.finance.addBudget}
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
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.categoryLabel}
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {expenseCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.budgetPeriodLabel}
                  </label>
                  <select
                    value={periodType}
                    onChange={(e) => setPeriodType(e.target.value as 'monthly' | 'weekly')}
                    className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  >
                    <option value="monthly">{t.finance.budgetMonthly}</option>
                    <option value="weekly">{t.finance.budgetWeekly}</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.budgetLimitLabel} ({currency})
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
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.alertThresholdLabel}
                </label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={thresholdPct}
                  onChange={(e) => setThresholdPct(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={carryForward}
                  onChange={(e) => setCarryForward(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-xs text-slate-700 dark:text-slate-300">
                  {t.finance.budgetCarryForwardLabel}
                </span>
              </label>

              {errorMsg && (
                <p className="text-xs text-red-600 dark:text-red-400" role="alert">
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer"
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
