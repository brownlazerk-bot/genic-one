import {
  ArrowDownLeft,
  ArrowUpRight,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import type {
  EnrichedSavingsGoal,
  FinanceDashboardReport,
  SavingsContribution,
  SupportedCurrency,
} from '../../types/finance';
import {
  formatCurrency,
  getTodayYmdClient,
  GOAL_TEMPLATES,
} from '../../utilities/financeFormat';

interface SavingsTabProps {
  currency: SupportedCurrency;
  timezone: string;
  goals: EnrichedSavingsGoal[];
  contributions: SavingsContribution[];
  emergencyFund: FinanceDashboardReport['emergencyFund'];
  onCreateGoal: (payload: {
    name: string;
    goal_type: 'standard' | 'emergency_fund';
    target_amount: number;
    current_amount: number;
    currency: SupportedCurrency;
    target_date: string | null;
    priority: 'low' | 'medium' | 'high';
    description: string;
  }) => Promise<void>;
  onUpdateGoalStatus: (goalId: string, status: 'active' | 'paused') => Promise<void>;
  onContribute: (
    goalId: string,
    payload: { amount: number; contributed_date?: string; note?: string }
  ) => Promise<void>;
  onWithdraw: (
    goalId: string,
    payload: { amount: number; contributed_date?: string; note?: string; confirmed: true }
  ) => Promise<void>;
  onDeleteGoal: (goalId: string) => Promise<void>;
  onUpdateEmergencyFund: (payload: {
    target_amount?: number;
    emergency_target_months?: number;
    essential_monthly_estimate?: number | null;
    currency: SupportedCurrency;
  }) => Promise<void>;
}

export function SavingsTab({
  currency,
  timezone,
  goals,
  contributions,
  emergencyFund,
  onCreateGoal,
  onUpdateGoalStatus,
  onContribute,
  onWithdraw,
  onDeleteGoal,
  onUpdateEmergencyFund,
}: SavingsTabProps) {
  const { t } = useLanguage();

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [goalType, setGoalType] = useState<'standard' | 'emergency_fund'>('standard');
  const [targetAmount, setTargetAmount] = useState('');
  const [initialAmount, setInitialAmount] = useState('0');
  const [targetDate, setTargetDate] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [description, setDescription] = useState('');

  const [movementGoal, setMovementGoal] = useState<EnrichedSavingsGoal | null>(null);
  const [movementType, setMovementType] = useState<'contribution' | 'withdrawal'>('contribution');
  const [movementAmount, setMovementAmount] = useState('');
  const [movementDate, setMovementDate] = useState(getTodayYmdClient(timezone));
  const [movementNote, setMovementNote] = useState('');
  const [withdrawConfirmed, setWithdrawConfirmed] = useState(false);

  const [efModalOpen, setEfModalOpen] = useState(false);
  const [efMonths, setEfMonths] = useState(String(emergencyFund.targetMonths || 3));
  const [efEssentialMonthly, setEfEssentialMonthly] = useState(
    emergencyFund.estimatedEssentialMonthly > 0 ? String(emergencyFund.estimatedEssentialMonthly) : ''
  );
  const [efTargetAmount, setEfTargetAmount] = useState(
    emergencyFund.configuredTarget > 0 ? String(emergencyFund.configuredTarget) : ''
  );

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const goalNameMap = new Map(goals.map((g) => [g.id, g.name]));

  const handleCreateGoalSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const tAmt = Number(targetAmount);
    const iAmt = Number(initialAmount || 0);
    if (!goalName.trim() || !Number.isFinite(tAmt) || tAmt <= 0) {
      setErrorMsg(`${t.finance.goalTargetLabel} > 0`);
      return;
    }
    setSubmitting(true);
    try {
      await onCreateGoal({
        name: goalName.trim(),
        goal_type: goalType,
        target_amount: tAmt,
        current_amount: Number.isFinite(iAmt) && iAmt >= 0 ? iAmt : 0,
        currency,
        target_date: targetDate || null,
        priority,
        description: description.trim(),
      });
      setGoalModalOpen(false);
      setGoalName('');
      setTargetAmount('');
      setInitialAmount('0');
      setTargetDate('');
      setDescription('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSubmitting(false);
    }
  };

  const openMovementModal = (goal: EnrichedSavingsGoal, type: 'contribution' | 'withdrawal') => {
    setMovementGoal(goal);
    setMovementType(type);
    setMovementAmount('');
    setMovementDate(getTodayYmdClient(timezone));
    setMovementNote('');
    setWithdrawConfirmed(false);
    setErrorMsg(null);
  };

  const handleMovementSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!movementGoal) return;
    setErrorMsg(null);
    const val = Number(movementAmount);
    if (!Number.isFinite(val) || val <= 0) {
      setErrorMsg(`${t.finance.amountLabel} > 0`);
      return;
    }
    if (movementType === 'withdrawal' && !withdrawConfirmed) {
      setErrorMsg(t.finance.withdrawConfirmLabel);
      return;
    }

    setSubmitting(true);
    try {
      if (movementType === 'contribution') {
        await onContribute(movementGoal.id, {
          amount: val,
          contributed_date: movementDate,
          note: movementNote.trim(),
        });
      } else {
        await onWithdraw(movementGoal.id, {
          amount: val,
          contributed_date: movementDate,
          note: movementNote.trim(),
          confirmed: true,
        });
      }
      setMovementGoal(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmergencySubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const months = Math.min(24, Math.max(1, Number(efMonths) || 3));
    const estMonthly = efEssentialMonthly.trim() ? Number(efEssentialMonthly) : null;
    const explicitTarget = efTargetAmount.trim() ? Number(efTargetAmount) : undefined;

    setSubmitting(true);
    try {
      await onUpdateEmergencyFund({
        emergency_target_months: months,
        essential_monthly_estimate:
          estMonthly !== null && Number.isFinite(estMonthly) && estMonthly >= 0
            ? estMonthly
            : null,
        target_amount:
          explicitTarget !== undefined && Number.isFinite(explicitTarget) && explicitTarget > 0
            ? explicitTarget
            : estMonthly && estMonthly > 0
              ? estMonthly * months
              : undefined,
        currency,
      });
      setEfModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSubmitting(false);
    }
  };

  const efGoalObj = goals.find((g) => g.id === emergencyFund.goalId) || null;

  return (
    <div className="space-y-6">
      {/* Emergency Fund Planner */}
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-600/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                {t.finance.emergencyFundTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {emergencyFund.targetMonths} {t.finance.emergencyTargetMonths} ·{' '}
                <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                  {emergencyFund.monthsCovered} {t.finance.emergencyMonthsCovered}
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {efGoalObj && (
              <button
                type="button"
                onClick={() => openMovementModal(efGoalObj, 'contribution')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[36px] rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.finance.goalContribute}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEfMonths(String(emergencyFund.targetMonths || 3));
                setEfEssentialMonthly(
                  emergencyFund.estimatedEssentialMonthly > 0
                    ? String(emergencyFund.estimatedEssentialMonthly)
                    : ''
                );
                setEfTargetAmount(
                  emergencyFund.configuredTarget > 0
                    ? String(emergencyFund.configuredTarget)
                    : ''
                );
                setErrorMsg(null);
                setEfModalOpen(true);
              }}
              className="px-3.5 py-2 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t.finance.emergencyConfigure}
            </button>
          </div>
        </div>

        <div className="h-2.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            style={{ width: `${Math.min(100, Math.max(0, emergencyFund.percentComplete))}%` }}
            className="h-full bg-emerald-600 dark:bg-emerald-500"
          />
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">
              {t.finance.savingsGoalsHeld}
            </dt>
            <dd className="text-sm font-mono tabular-nums font-semibold text-slate-950 dark:text-white mt-0.5">
              {formatCurrency(emergencyFund.currentAmount, currency)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">
              {t.finance.emergencyRecommendedTarget}
            </dt>
            <dd className="text-sm font-mono tabular-nums font-semibold text-slate-950 dark:text-white mt-0.5">
              {formatCurrency(emergencyFund.configuredTarget, currency)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">
              {t.finance.emergencyEstimatedMonthly}
            </dt>
            <dd className="text-sm font-mono tabular-nums font-semibold text-slate-950 dark:text-white mt-0.5">
              {formatCurrency(emergencyFund.estimatedEssentialMonthly, currency)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-slate-500 dark:text-slate-400">
              {t.finance.emergencyMonthsCovered}
            </dt>
            <dd className="text-sm font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
              {emergencyFund.monthsCovered} / {emergencyFund.targetMonths}
            </dd>
          </div>
        </dl>
      </section>

      {/* Goals Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
          {t.finance.savingsProgressTitle}
        </h3>
        <button
          type="button"
          onClick={() => {
            setGoalName('');
            setGoalType('standard');
            setTargetAmount('');
            setInitialAmount('0');
            setErrorMsg(null);
            setGoalModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t.finance.addGoal}</span>
        </button>
      </div>

      {/* Savings Goals Grid */}
      {goals.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center text-sm text-slate-500 dark:text-slate-400">
          {t.finance.emptyGoals}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {goals.map((g) => {
            const statusText =
              g.status === 'completed'
                ? t.finance.goalStatusCompleted
                : g.status === 'paused'
                  ? t.finance.goalStatusPaused
                  : t.finance.goalStatusActive;
            const priorityText =
              g.priority === 'high'
                ? t.finance.goalPriorityHigh
                : g.priority === 'low'
                  ? t.finance.goalPriorityLow
                  : t.finance.goalPriorityMedium;

            return (
              <article
                key={g.id}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                      {g.name}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {statusText} · {priorityText}
                      {g.target_date ? ` · ${g.target_date}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {g.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateGoalStatus(g.id, g.status === 'paused' ? 'active' : 'paused')
                        }
                        title={g.status === 'paused' ? t.finance.goalResume : t.finance.goalPause}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {g.status === 'paused' ? (
                          <Play className="w-4 h-4" />
                        ) : (
                          <Pause className="w-4 h-4" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteGoal(g.id)}
                      aria-label={t.finance.deleteAction}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono tabular-nums">
                    <span className="font-semibold text-slate-950 dark:text-white">
                      {formatCurrency(g.current_amount_num, g.currency)}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {g.percent_complete}% / {formatCurrency(g.target_amount_num, g.currency)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      style={{ width: `${Math.min(100, Math.max(0, g.percent_complete))}%` }}
                      className={
                        g.status === 'completed'
                          ? 'h-full bg-emerald-600'
                          : 'h-full bg-blue-600 dark:bg-blue-500'
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {t.finance.budgetRemaining}: {formatCurrency(g.remaining_amount, g.currency)}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openMovementModal(g, 'contribution')}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      <span>{t.finance.goalContribute}</span>
                    </button>
                    {g.current_amount_num > 0 && (
                      <button
                        type="button"
                        onClick={() => openMovementModal(g, 'withdrawal')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <ArrowDownLeft className="w-3.5 h-3.5" />
                        <span>{t.finance.goalWithdraw}</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Contribution / Withdrawal History */}
      {contributions.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h4 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
              {t.finance.contributionHistoryTitle}
            </h4>
          </div>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {contributions.slice(0, 12).map((c) => {
              const isWithdraw = c.entry_type === 'withdrawal';
              return (
                <li
                  key={c.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {goalNameMap.get(c.goal_id) || 'Savings Goal'}
                      {c.note ? ` · ${c.note}` : ''}
                    </p>
                    <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      {c.contributed_date}
                    </p>
                  </div>
                  <span
                    className={
                      isWithdraw
                        ? 'font-mono tabular-nums text-sm font-semibold text-amber-700 dark:text-amber-400 shrink-0'
                        : 'font-mono tabular-nums text-sm font-semibold text-emerald-700 dark:text-emerald-400 shrink-0'
                    }
                  >
                    {isWithdraw ? '-' : '+'}
                    {formatCurrency(c.amount, c.currency)}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Create Goal Modal */}
      {goalModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                {t.finance.addGoal}
              </h3>
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {GOAL_TEMPLATES.map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => {
                    setGoalName(tpl);
                    setGoalType(tpl === 'Emergency fund' ? 'emergency_fund' : 'standard');
                  }}
                  className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {tpl}
                </button>
              ))}
            </div>

            <form onSubmit={handleCreateGoalSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.goalNameLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={goalName}
                  onChange={(e) => setGoalName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.goalTargetLabel} ({currency})
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Starting balance
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={initialAmount}
                    onChange={(e) => setInitialAmount(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.goalPriorityLabel}
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as 'low' | 'medium' | 'high')}
                    className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  >
                    <option value="low">{t.finance.goalPriorityLow}</option>
                    <option value="medium">{t.finance.goalPriorityMedium}</option>
                    <option value="high">{t.finance.goalPriorityHigh}</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.goalTargetDateLabel}
                  </label>
                  <input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {errorMsg && (
                <p className="text-xs text-red-600 dark:text-red-400" role="alert">
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(false)}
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

      {/* Contribution / Withdrawal Modal */}
      {movementGoal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                {movementType === 'contribution' ? t.finance.goalContribute : t.finance.goalWithdraw} · {movementGoal.name}
              </h3>
              <button
                type="button"
                onClick={() => setMovementGoal(null)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleMovementSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.amountLabel} ({movementGoal.currency})
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    max={movementType === 'withdrawal' ? movementGoal.current_amount_num : undefined}
                    step="any"
                    value={movementAmount}
                    onChange={(e) => setMovementAmount(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.dateLabel}
                  </label>
                  <input
                    type="date"
                    required
                    value={movementDate}
                    onChange={(e) => setMovementDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.notesLabel}
                </label>
                <input
                  type="text"
                  maxLength={1000}
                  value={movementNote}
                  onChange={(e) => setMovementNote(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              {movementType === 'withdrawal' && (
                <label className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/30 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={withdrawConfirmed}
                    onChange={(e) => setWithdrawConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-amber-400 text-amber-600"
                  />
                  <span className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                    {t.finance.withdrawConfirmLabel}
                  </span>
                </label>
              )}

              {errorMsg && (
                <p className="text-xs text-red-600 dark:text-red-400" role="alert">
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setMovementGoal(null)}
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

      {/* Emergency Fund Config Modal */}
      {efModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                {t.finance.emergencyFundTitle}
              </h3>
              <button
                type="button"
                onClick={() => setEfModalOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEmergencySubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.emergencyTargetMonths} (1–24)
                </label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={efMonths}
                  onChange={(e) => setEfMonths(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.emergencyEstimatedMonthly} ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={efEssentialMonthly}
                  onChange={(e) => setEfEssentialMonthly(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.goalTargetLabel} ({currency})
                </label>
                <input
                  type="number"
                  min="1"
                  step="any"
                  value={efTargetAmount}
                  onChange={(e) => setEfTargetAmount(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              {errorMsg && (
                <p className="text-xs text-red-600 dark:text-red-400" role="alert">
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEfModalOpen(false)}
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
