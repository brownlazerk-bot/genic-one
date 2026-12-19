import { Download, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import type { CsvReportType, FinanceDashboardReport } from '../../types/finance';
import { formatCurrency } from '../../utilities/financeFormat';

interface ReportsTabProps {
  report: FinanceDashboardReport;
  onExportCsv: (type: CsvReportType) => Promise<void>;
}

export function ReportsTab({ report, onExportCsv }: ReportsTabProps) {
  const { t } = useLanguage();
  const [downloading, setDownloading] = useState<CsvReportType | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const exports: Array<{ type: CsvReportType; label: string }> = [
    { type: 'summary', label: t.finance.exportSummaryCsv },
    { type: 'transactions', label: t.finance.exportTransactionsCsv },
    { type: 'income', label: t.finance.exportIncomeCsv },
    { type: 'expense', label: t.finance.exportExpensesCsv },
    { type: 'budgets', label: t.finance.exportBudgetsCsv },
    { type: 'goals', label: t.finance.exportGoalsCsv },
    { type: 'debts', label: t.finance.exportDebtsCsv },
  ];

  const handleDownload = async (type: CsvReportType) => {
    setDownloading(type);
    setErrorMsg(null);
    try {
      await onExportCsv(type);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setDownloading(null);
    }
  };

  const rows: Array<{ label: string; value: number; accent?: 'income' | 'expense' | 'neutral' }> = [
    { label: t.finance.totalIncome, value: report.summary.grossIncome, accent: 'income' },
    { label: t.finance.workExpenses, value: report.summary.workExpenses, accent: 'expense' },
    { label: t.finance.netIncome, value: report.summary.netIncome, accent: 'income' },
    { label: t.finance.personalExpenses, value: report.summary.personalExpenses, accent: 'expense' },
    { label: t.finance.totalExpenses, value: report.summary.totalExpenses, accent: 'expense' },
    { label: t.finance.netCashSavings, value: report.summary.netCashSavings, accent: 'neutral' },
    {
      label: t.finance.savingsGoalsHeld,
      value: report.summary.allTimeTotalSavingsGoals,
      accent: 'neutral',
    },
    {
      label: t.finance.remainingAvailable,
      value: report.summary.remainingAvailableMoney,
      accent: 'neutral',
    },
    {
      label: t.finance.totalBalance,
      value: report.summary.allTimeAvailableBalance,
      accent: 'neutral',
    },
  ];

  return (
    <div className="space-y-6">
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-blue-600/10 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
              {t.finance.reportsTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.finance.reportsSubtitle} ({report.period.startDate} → {report.period.endDate} ·{' '}
              {report.currency})
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {exports.map((ex) => (
            <button
              key={ex.type}
              type="button"
              disabled={downloading !== null}
              onClick={() => handleDownload(ex.type)}
              className="flex items-center justify-between gap-2 px-4 py-3 min-h-[44px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer disabled:opacity-50"
            >
              <span className="truncate">{ex.label}</span>
              <Download className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            </button>
          ))}
        </div>

        {errorMsg && (
          <p className="text-xs text-red-600 dark:text-red-400" role="alert">
            {errorMsg}
          </p>
        )}
      </section>

      {/* Financial Summary Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h4 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
            {report.period.startDate} → {report.period.endDate}
          </h4>
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {report.currency}
          </span>
        </div>
        <dl className="divide-y divide-slate-200 dark:divide-slate-800">
          {rows.map((row) => (
            <div
              key={row.label}
              className="px-6 py-3.5 flex items-center justify-between gap-4 text-sm"
            >
              <dt className="text-slate-700 dark:text-slate-300">{row.label}</dt>
              <dd
                className={
                  row.accent === 'income'
                    ? 'font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400'
                    : row.accent === 'expense'
                      ? 'font-mono tabular-nums font-semibold text-red-600 dark:text-red-400'
                      : 'font-mono tabular-nums font-semibold text-slate-950 dark:text-white'
                }
              >
                {formatCurrency(row.value, report.currency)}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
