import { CheckCircle2, Edit3, Plus, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import type { FinanceTransaction } from '../../types/finance';
import { formatCurrency, getPaymentMethodLabel } from '../../utilities/financeFormat';

interface TransactionsTabProps {
  currency: string;
  transactions: FinanceTransaction[];
  loading: boolean;
  onAddIncome: () => void;
  onAddExpense: () => void;
  onEdit: (tx: FinanceTransaction) => void;
  onMarkReceived: (tx: FinanceTransaction) => Promise<void>;
  onDelete: (txId: string) => Promise<void>;
}

export function TransactionsTab({
  currency,
  transactions,
  loading,
  onAddIncome,
  onAddExpense,
  onEdit,
  onMarkReceived,
  onDelete,
}: TransactionsTabProps) {
  const { t } = useLanguage();

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'work' | 'personal'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'expected'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (kindFilter !== 'all' && tx.kind !== kindFilter) return false;
      if (statusFilter !== 'all' && tx.status !== statusFilter) return false;
      if (scopeFilter === 'work' && !(tx.kind === 'expense' && tx.is_work_expense)) return false;
      if (scopeFilter === 'personal' && !(tx.kind === 'expense' && !tx.is_work_expense)) return false;
      if (q) {
        const hay = `${tx.title} ${tx.category} ${tx.source_or_payee} ${tx.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, search, kindFilter, scopeFilter, statusFilter]);

  const handleReceive = async (tx: FinanceTransaction) => {
    setBusyId(tx.id);
    try {
      await onMarkReceived(tx);
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (txId: string) => {
    setBusyId(txId);
    try {
      await onDelete(txId);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.finance.searchPlaceholder}
              className="w-full min-h-[38px] pl-9 pr-3 py-1.5 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            />
          </div>

          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | 'income' | 'expense')}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            <option value="all">{t.finance.filterAllKinds}</option>
            <option value="income">{t.finance.filterIncomeOnly}</option>
            <option value="expense">{t.finance.filterExpensesOnly}</option>
          </select>

          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as 'all' | 'work' | 'personal')}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            <option value="all">{t.finance.filterAllKinds}</option>
            <option value="work">{t.finance.filterWorkOnly}</option>
            <option value="personal">{t.finance.filterPersonalOnly}</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'completed' | 'expected')}
            className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            <option value="all">{t.finance.statusLabel}</option>
            <option value="completed">{t.finance.filterCompleted}</option>
            <option value="expected">{t.finance.filterExpected}</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onAddIncome}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.finance.addIncome}</span>
          </button>
          <button
            type="button"
            onClick={onAddExpense}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.finance.addExpense}</span>
          </button>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {t.common.loading}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {t.finance.emptyTransactions}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">{t.finance.dateLabel}</th>
                  <th className="py-3 px-4">{t.finance.titleLabel}</th>
                  <th className="py-3 px-4">{t.finance.categoryLabel}</th>
                  <th className="py-3 px-4">{t.finance.paymentMethodLabel}</th>
                  <th className="py-3 px-4 text-right">{t.finance.amountLabel}</th>
                  <th className="py-3 px-4 text-right">{t.finance.editAction}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filtered.map((tx) => {
                  const isIncome = tx.kind === 'income';
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {tx.transaction_date}
                      </td>
                      <td className="py-3 px-4 min-w-[200px]">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {tx.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {tx.source_or_payee ? tx.source_or_payee : isIncome ? t.finance.filterIncomeOnly : t.finance.filterExpensesOnly}
                          {tx.is_work_expense && ` · ${t.finance.workExpenseBadge}`}
                          {tx.is_essential && ` · ${t.finance.essentialBadge}`}
                          {tx.status === 'expected' && ` · ${t.finance.expectedBadge}`}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {tx.category}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {getPaymentMethodLabel(tx.payment_method, t)}
                      </td>
                      <td
                        className={
                          isIncome
                            ? 'py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap'
                            : 'py-3 px-4 text-right font-mono tabular-nums font-semibold text-red-600 dark:text-red-400 whitespace-nowrap'
                        }
                      >
                        {isIncome ? '+' : '-'}
                        {formatCurrency(tx.amount, tx.currency || currency)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {isIncome && tx.status === 'expected' && (
                            <button
                              type="button"
                              disabled={busyId === tx.id}
                              onClick={() => handleReceive(tx)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-300 dark:border-emerald-500/40 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>{t.finance.markReceived}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onEdit(tx)}
                            aria-label={t.finance.editAction}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === tx.id}
                            onClick={() => handleRemove(tx.id)}
                            aria-label={t.finance.deleteAction}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 dark:text-slate-400 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
