import { CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import type {
  DebtRepayment,
  FinanceDashboardReport,
  FinancialDebt,
  PaymentMethod,
  SupportedCurrency,
} from '../../types/finance';
import { formatCurrency, getTodayYmdClient } from '../../utilities/financeFormat';

interface DebtsTabProps {
  currency: SupportedCurrency;
  timezone: string;
  todayYmd: string;
  debts: FinancialDebt[];
  repayments: DebtRepayment[];
  debtsSummary: FinanceDashboardReport['debtsSummary'];
  onCreateDebt: (payload: {
    direction: 'i_owe' | 'owed_to_me';
    counterparty_name: string;
    title: string;
    original_amount: number;
    currency: SupportedCurrency;
    due_date: string | null;
    notes: string;
  }) => Promise<void>;
  onRecordRepayment: (
    debtId: string,
    payload: {
      amount: number;
      repayment_date?: string;
      payment_method?: PaymentMethod;
      note?: string;
    }
  ) => Promise<void>;
  onDeleteDebt: (debtId: string) => Promise<void>;
}

export function DebtsTab({
  currency,
  timezone,
  todayYmd,
  debts,
  repayments,
  debtsSummary,
  onCreateDebt,
  onRecordRepayment,
  onDeleteDebt,
}: DebtsTabProps) {
  const { t } = useLanguage();

  const [directionFilter, setDirectionFilter] = useState<'all' | 'i_owe' | 'owed_to_me'>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [direction, setDirection] = useState<'i_owe' | 'owed_to_me'>('i_owe');
  const [counterparty, setCounterparty] = useState('');
  const [title, setTitle] = useState('');
  const [originalAmount, setOriginalAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  const [repayDebt, setRepayDebt] = useState<FinancialDebt | null>(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [repayDate, setRepayDate] = useState(getTodayYmdClient(timezone));
  const [repayMethod, setRepayMethod] = useState<PaymentMethod>('mobile_money');
  const [repayNote, setRepayNote] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const visibleDebts = debts.filter((d) =>
    directionFilter === 'all' ? true : d.direction === directionFilter
  );

  const debtTitleMap = new Map(debts.map((d) => [d.id, `${d.counterparty_name} · ${d.title}`]));

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const amt = Number(originalAmount);
    if (!counterparty.trim() || !title.trim() || !Number.isFinite(amt) || amt <= 0) {
      setErrorMsg(`${t.finance.originalAmountLabel} > 0`);
      return;
    }
    setSubmitting(true);
    try {
      await onCreateDebt({
        direction,
        counterparty_name: counterparty.trim(),
        title: title.trim(),
        original_amount: amt,
        currency,
        due_date: dueDate || null,
        notes: notes.trim(),
      });
      setCreateOpen(false);
      setCounterparty('');
      setTitle('');
      setOriginalAmount('');
      setDueDate('');
      setNotes('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRepaySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!repayDebt) return;
    setErrorMsg(null);
    const amt = Number(repayAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErrorMsg(`${t.finance.amountLabel} > 0`);
      return;
    }
    setSubmitting(true);
    try {
      await onRecordRepayment(repayDebt.id, {
        amount: amt,
        repayment_date: repayDate,
        payment_method: repayMethod,
        note: repayNote.trim(),
      });
      setRepayDebt(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Debt Totals Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.finance.debtIOwe}</p>
          <p className="font-display text-xl font-semibold font-mono tabular-nums text-red-600 dark:text-red-400">
            {formatCurrency(debtsSummary.totalIOweRemaining, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {debtsSummary.activeIOweCount} {t.finance.debtStatusActive}
          </p>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.finance.debtOwedToMe}</p>
          <p className="font-display text-xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatCurrency(debtsSummary.totalOwedToMeRemaining, currency)}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {debtsSummary.activeOwedToMeCount} {t.finance.debtStatusActive}
          </p>
        </div>

        <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t.finance.debtOverdueBadge}
          </p>
          <p className="font-display text-xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white">
            {debtsSummary.overdueCount}
          </p>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {(['all', 'i_owe', 'owed_to_me'] as const).map((df) => (
            <button
              key={df}
              type="button"
              onClick={() => setDirectionFilter(df)}
              className={
                directionFilter === df
                  ? 'px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold bg-slate-900 text-white dark:bg-blue-600/20 dark:text-blue-300 border border-slate-900 dark:border-blue-500/40 cursor-pointer'
                  : 'px-3.5 py-1.5 min-h-[36px] rounded-lg text-xs font-medium bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 cursor-pointer'
              }
            >
              {df === 'all'
                ? t.finance.filterAllKinds
                : df === 'i_owe'
                  ? t.finance.debtIOwe
                  : t.finance.debtOwedToMe}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[38px] rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 text-xs font-semibold cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t.finance.addDebt}</span>
        </button>
      </div>

      {/* Debts List */}
      {visibleDebts.length === 0 ? (
        <div className="p-10 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center text-sm text-slate-500 dark:text-slate-400">
          {t.finance.emptyDebts}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleDebts.map((d) => {
            const orig = Number(d.original_amount);
            const rem = Number(d.remaining_amount);
            const paidPct = orig > 0 ? Math.min(100, Math.round(((orig - rem) / orig) * 100)) : 0;
            const isOverdue =
              d.status !== 'paid_off' && Boolean(d.due_date && d.due_date < todayYmd);
            const statusText =
              d.status === 'paid_off'
                ? t.finance.debtStatusPaidOff
                : d.status === 'partially_paid'
                  ? t.finance.debtStatusPartial
                  : t.finance.debtStatusActive;

            return (
              <article
                key={d.id}
                className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="font-display text-sm font-semibold text-slate-950 dark:text-white truncate">
                      {d.counterparty_name} · {d.title}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      <span
                        className={
                          d.direction === 'i_owe'
                            ? 'text-red-600 dark:text-red-400 font-medium'
                            : 'text-emerald-700 dark:text-emerald-400 font-medium'
                        }
                      >
                        {d.direction === 'i_owe' ? t.finance.debtIOwe : t.finance.debtOwedToMe}
                      </span>{' '}
                      · {statusText}
                      {d.due_date ? ` · ${t.finance.dueDateLabel}: ${d.due_date}` : ''}
                      {isOverdue && (
                        <span className="text-red-600 dark:text-red-400 font-semibold">
                          {' '}
                          · {t.finance.debtOverdueBadge}
                        </span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteDebt(d.id)}
                    aria-label={t.finance.deleteAction}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono tabular-nums">
                    <span className="font-semibold text-slate-950 dark:text-white">
                      {t.finance.remainingAmountLabel}: {formatCurrency(rem, d.currency)}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400">
                      {paidPct}% / {formatCurrency(orig, d.currency)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      style={{ width: `${paidPct}%` }}
                      className={
                        d.status === 'paid_off'
                          ? 'h-full bg-emerald-600'
                          : 'h-full bg-blue-600 dark:bg-blue-500'
                      }
                    />
                  </div>
                </div>

                {d.status !== 'paid_off' && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRepayDebt(d);
                        setRepayAmount(String(rem));
                        setRepayDate(getTodayYmdClient(timezone));
                        setRepayNote('');
                        setErrorMsg(null);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t.finance.recordRepayment}</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Repayment Ledger */}
      {repayments.length > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h4 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
              {t.finance.recordRepayment}
            </h4>
          </div>
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {repayments.slice(0, 12).map((rep) => (
              <li
                key={rep.id}
                className="px-5 py-3 flex items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {debtTitleMap.get(rep.debt_id) || t.finance.debtRepaymentFallback}
                    {rep.note ? ` · ${rep.note}` : ''}
                  </p>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {rep.repayment_date}
                  </p>
                </div>
                <span className="font-mono tabular-nums font-semibold text-slate-950 dark:text-white shrink-0">
                  {formatCurrency(rep.amount, rep.currency)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Create Debt Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                {t.finance.addDebt}
              </h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.debtDirectionLabel}
                </label>
                <select
                  value={direction}
                  onChange={(e) => setDirection(e.target.value as 'i_owe' | 'owed_to_me')}
                  className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="i_owe">{t.finance.debtIOwe}</option>
                  <option value="owed_to_me">{t.finance.debtOwedToMe}</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.counterpartyLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={counterparty}
                  onChange={(e) => setCounterparty(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.titleLabel}
                </label>
                <input
                  type="text"
                  required
                  maxLength={200}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.originalAmountLabel} ({currency})
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="any"
                    value={originalAmount}
                    onChange={(e) => setOriginalAmount(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.dueDateLabel}
                  </label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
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
                  onClick={() => setCreateOpen(false)}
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

      {/* Record Repayment Modal */}
      {repayDebt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                {t.finance.recordRepayment} · {repayDebt.counterparty_name}
              </h3>
              <button
                type="button"
                onClick={() => setRepayDebt(null)}
                className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRepaySubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.finance.amountLabel} ({repayDebt.currency})
                  </label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    max={Number(repayDebt.remaining_amount)}
                    step="any"
                    value={repayAmount}
                    onChange={(e) => setRepayAmount(e.target.value)}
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
                    value={repayDate}
                    onChange={(e) => setRepayDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 text-sm font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.finance.paymentMethodLabel}
                </label>
                <select
                  value={repayMethod}
                  onChange={(e) => setRepayMethod(e.target.value as PaymentMethod)}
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
                  {t.finance.notesLabel}
                </label>
                <input
                  type="text"
                  maxLength={1000}
                  value={repayNote}
                  onChange={(e) => setRepayNote(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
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
                  onClick={() => setRepayDebt(null)}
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
