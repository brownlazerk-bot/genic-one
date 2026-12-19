import { useLanguage } from '../../hooks/useLanguage';
import type { CategoryBreakdownItem, MonthlyChartPoint } from '../../types/finance';
import { formatCompactCurrency, formatCurrency } from '../../utilities/financeFormat';

interface FinanceChartsProps {
  currency: string;
  monthlySeries: MonthlyChartPoint[];
  expenseBreakdown: CategoryBreakdownItem[];
}

export function FinanceCharts({
  currency,
  monthlySeries,
  expenseBreakdown,
}: FinanceChartsProps) {
  const { t } = useLanguage();

  const maxMonthlyVal = Math.max(
    1,
    ...monthlySeries.flatMap((m) => [m.income, m.totalExpenses, Math.max(0, m.netIncome)])
  );

  const hasMonthlyData = monthlySeries.some((m) => m.income > 0 || m.totalExpenses > 0);
  const topCategories = expenseBreakdown.slice(0, 7);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Income vs. Expenses (6 Months) */}
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.finance.incomeVsExpensesTitle}
          </h3>
          <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-500" />
              {t.finance.totalIncome}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-red-600 dark:bg-red-500" />
              {t.finance.totalExpenses}
            </span>
          </div>
        </div>

        {!hasMonthlyData ? (
          <div className="h-52 flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 px-4 text-center">
            {t.finance.emptyTransactions}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="h-52 flex items-end justify-between gap-2 sm:gap-3 pt-4 border-b border-slate-200 dark:border-slate-800 pb-2">
              {monthlySeries.map((pt) => {
                const incHeight = Math.round((pt.income / maxMonthlyVal) * 100);
                const expHeight = Math.round((pt.totalExpenses / maxMonthlyVal) * 100);
                return (
                  <div
                    key={pt.monthKey}
                    className="flex-1 min-w-0 flex flex-col items-center justify-end h-full gap-2"
                  >
                    <div className="w-full h-full flex items-end justify-center gap-1.5 px-0.5">
                      <div
                        title={`${pt.label} · ${t.finance.totalIncome}: ${formatCurrency(pt.income, currency)}`}
                        style={{ height: `${pt.income > 0 ? Math.max(4, incHeight) : 0}%` }}
                        className="w-3.5 sm:w-4.5 rounded-t-sm bg-emerald-600 dark:bg-emerald-500 transition-all"
                      />
                      <div
                        title={`${pt.label} · ${t.finance.totalExpenses}: ${formatCurrency(pt.totalExpenses, currency)}`}
                        style={{ height: `${pt.totalExpenses > 0 ? Math.max(4, expHeight) : 0}%` }}
                        className="w-3.5 sm:w-4.5 rounded-t-sm bg-red-600 dark:bg-red-500 transition-all"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-6 gap-1 text-center">
              {monthlySeries.map((pt) => (
                <div key={pt.monthKey} className="space-y-0.5 min-w-0">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300 truncate">
                    {pt.label}
                  </p>
                  <p
                    className={
                      pt.netCashflow >= 0
                        ? 'text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400 truncate'
                        : 'text-[11px] font-mono tabular-nums text-red-600 dark:text-red-400 truncate'
                    }
                    title={`${t.finance.netCashSavings}: ${formatCurrency(pt.netCashflow, currency)}`}
                  >
                    {pt.netCashflow >= 0 ? '+' : ''}
                    {formatCompactCurrency(pt.netCashflow, currency)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Expense Category Breakdown */}
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.finance.expenseBreakdownTitle}
          </h3>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{currency}</span>
        </div>

        {topCategories.length === 0 ? (
          <div className="h-52 flex items-center justify-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 px-4 text-center">
            {t.finance.emptyTransactions}
          </div>
        ) : (
          <div className="space-y-3.5">
            {topCategories.map((cat) => (
              <div key={cat.category} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {cat.category}
                    </span>
                    {cat.work_total > 0 && (
                      <span className="text-[11px] text-amber-700 dark:text-amber-400 shrink-0">
                        · {t.finance.workExpenseBadge} {formatCompactCurrency(cat.work_total, currency)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline gap-2.5 shrink-0 font-mono tabular-nums">
                    <span className="text-slate-900 dark:text-slate-100 font-semibold">
                      {formatCurrency(cat.total, currency)}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400 w-10 text-right">
                      {cat.percent}%
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    style={{ width: `${Math.min(100, Math.max(2, cat.percent))}%` }}
                    className="h-full bg-blue-600 dark:bg-blue-500 rounded-sm"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
