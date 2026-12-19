import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  Landmark,
  PieChart,
  Plus,
  Sparkles,
  Target,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { BudgetsTab } from '../components/finance/BudgetsTab';
import { DebtsTab } from '../components/finance/DebtsTab';
import { FinanceCharts } from '../components/finance/FinanceCharts';
import { RecurringTab } from '../components/finance/RecurringTab';
import { ReportsTab } from '../components/finance/ReportsTab';
import { SavingsTab } from '../components/finance/SavingsTab';
import { TransactionModal } from '../components/finance/TransactionModal';
import { TransactionsTab } from '../components/finance/TransactionsTab';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import {
  contributeToSavingsGoal,
  createDebtRecord,
  createFinanceCategory,
  createRecurringItem,
  createSavingsGoal,
  createTransaction,
  deleteBudget,
  deleteDebtRecord,
  deleteRecurringItem,
  deleteSavingsGoal,
  deleteTransaction,
  downloadFinanceCsvReport,
  fetchDebtsData,
  fetchFinanceDashboard,
  fetchFinanceInsights,
  fetchRecurringItems,
  fetchSavingsGoalsData,
  fetchTransactions,
  FinanceApiError,
  markIncomeReceived,
  processDueRecurringItems,
  recordDebtRepayment,
  saveBudget,
  updateEmergencyFundSettings,
  updateRecurringItem,
  updateSavingsGoal,
  updateTransaction,
  withdrawFromSavingsGoal,
} from '../services/financeService';
import type {
  CsvReportType,
  DebtRepayment,
  FinanceCategory,
  FinanceDashboardReport,
  FinanceInsightsResult,
  FinancePreferences,
  FinanceTransaction,
  FinancialDebt,
  PaymentMethod,
  PeriodPreset,
  RecurringFinancialItem,
  SavingsContribution,
  SupportedCurrency,
} from '../types/finance';
import {
  CURRENCY_NAMES,
  formatCurrency,
  getTodayYmdClient,
  SUPPORTED_CURRENCIES,
} from '../utilities/financeFormat';
import { getSafeTimezone } from '../utilities/productivityTime';

type FinanceTab =
  | 'overview'
  | 'transactions'
  | 'budgets'
  | 'savings'
  | 'recurring'
  | 'debts'
  | 'reports';

export function FinancePage() {
  const { session, profile } = useAuth();
  const { t } = useLanguage();
  const timezone = getSafeTimezone(profile?.timezone);

  const [activeTab, setActiveTab] = useState<FinanceTab>('overview');
  const [period, setPeriod] = useState<PeriodPreset>('month');
  const [customStart, setCustomStart] = useState(() => getTodayYmdClient(timezone));
  const [customEnd, setCustomEnd] = useState(() => getTodayYmdClient(timezone));
  const [selectedCurrency, setSelectedCurrency] = useState<SupportedCurrency | ''>('');

  const [report, setReport] = useState<FinanceDashboardReport | null>(null);
  const [preferences, setPreferences] = useState<FinancePreferences | null>(null);
  const [customCategories, setCustomCategories] = useState<FinanceCategory[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [contributions, setContributions] = useState<SavingsContribution[]>([]);
  const [recurringItems, setRecurringItems] = useState<RecurringFinancialItem[]>([]);
  const [debts, setDebts] = useState<FinancialDebt[]>([]);
  const [repayments, setRepayments] = useState<DebtRepayment[]>([]);

  const [loading, setLoading] = useState(true);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [txModalState, setTxModalState] = useState<{
    open: boolean;
    initialKind: 'income' | 'expense';
    editing: FinanceTransaction | null;
  }>({ open: false, initialKind: 'expense', editing: null });

  const [insightsQuestion, setInsightsQuestion] = useState('');
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insights, setInsights] = useState<FinanceInsightsResult | null>(null);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const activeCurrency: SupportedCurrency =
    (selectedCurrency as SupportedCurrency) ||
    (report?.currency as SupportedCurrency) ||
    preferences?.default_currency ||
    'RWF';

  const loadAllFinanceData = useCallback(async () => {
    if (!session?.access_token) return;
    setLoading(true);
    setErrorMsg(null);
    setMigrationRequired(false);

    try {
      const dashRes = await fetchFinanceDashboard(session.access_token, {
        period,
        startDate: period === 'custom' ? customStart : undefined,
        endDate: period === 'custom' ? customEnd : undefined,
        currency: selectedCurrency || undefined,
      });

      setReport(dashRes.report);
      setPreferences(dashRes.preferences);
      setCustomCategories(dashRes.customCategories);
      if (!selectedCurrency) {
        setSelectedCurrency(dashRes.report.currency as SupportedCurrency);
      }

      const effCurr = selectedCurrency || dashRes.report.currency;
      const [txList, goalsRes, recList, debtRes] = await Promise.all([
        fetchTransactions(session.access_token, { currency: effCurr }),
        fetchSavingsGoalsData(session.access_token, effCurr),
        fetchRecurringItems(session.access_token),
        fetchDebtsData(session.access_token),
      ]);

      setTransactions(txList);
      setContributions(goalsRes.contributions);
      setRecurringItems(recList);
      setDebts(debtRes.debts);
      setRepayments(debtRes.repayments);

      window.dispatchEvent(new CustomEvent('genic:notifications-updated'));
    } catch (err) {
      if (err instanceof FinanceApiError && err.code === 'MIGRATION_REQUIRED') {
        setMigrationRequired(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : t.settings.saveError);
      }
    } finally {
      setLoading(false);
    }
  }, [session?.access_token, period, customStart, customEnd, selectedCurrency, t.settings.saveError]);

  useEffect(() => {
    loadAllFinanceData();
  }, [loadAllFinanceData]);

  const handleAnalyzeInsights = async () => {
    if (!session?.access_token) return;
    setInsightsLoading(true);
    setInsightsError(null);
    try {
      const res = await fetchFinanceInsights(session.access_token, {
        period,
        startDate: period === 'custom' ? customStart : undefined,
        endDate: period === 'custom' ? customEnd : undefined,
        currency: activeCurrency,
        question: insightsQuestion.trim() || undefined,
      });
      setInsights(res.insights);
    } catch (err) {
      setInsightsError(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setInsightsLoading(false);
    }
  };

  const handleSaveTransaction = async (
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
  ) => {
    if (!session?.access_token) return;
    if (editingId) {
      await updateTransaction(session.access_token, editingId, payload);
    } else {
      await createTransaction(session.access_token, payload);
    }
    await loadAllFinanceData();
  };

  const handleExportCsv = async (type: CsvReportType) => {
    if (!session?.access_token) return;
    await downloadFinanceCsvReport(session.access_token, {
      type,
      period,
      startDate: period === 'custom' ? customStart : undefined,
      endDate: period === 'custom' ? customEnd : undefined,
      currency: activeCurrency,
    });
  };

  const tabs: Array<{ id: FinanceTab; label: string }> = [
    { id: 'overview', label: t.finance.tabOverview },
    { id: 'transactions', label: t.finance.tabTransactions },
    { id: 'budgets', label: t.finance.tabBudgets },
    { id: 'savings', label: t.finance.tabSavings },
    { id: 'recurring', label: t.finance.tabRecurring },
    { id: 'debts', label: t.finance.tabDebts },
    { id: 'reports', label: t.finance.tabReports },
  ];

  return (
    <DashboardLayout pageTitle={t.finance.pageTitle}>
      <div className="space-y-6">
        {/* Header & Primary Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
              GENIC <span aria-hidden="true">·</span> {t.finance.phaseLabel}
            </p>
            <h2 className="font-display text-2xl font-semibold text-slate-950 dark:text-white">
              {t.finance.pageTitle}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              {t.finance.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label={t.finance.currencyLabel}
              value={activeCurrency}
              onChange={(e) => setSelectedCurrency(e.target.value as SupportedCurrency)}
              className="min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {CURRENCY_NAMES[c]}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={migrationRequired}
              onClick={() =>
                setTxModalState({ open: true, initialKind: 'income', editing: null })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.finance.addIncome}</span>
            </button>

            <button
              type="button"
              disabled={migrationRequired}
              onClick={() =>
                setTxModalState({ open: true, initialKind: 'expense', editing: null })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.finance.addExpense}</span>
            </button>
          </div>
        </div>

        {/* Migration Notice Banner */}
        {migrationRequired && (
          <div
            role="alert"
            className="p-5 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-950/30 flex items-start gap-3"
          >
            <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              <p className="font-semibold">
                {t.finance.migrationRequiredTitle}
              </p>
              <p>
                {t.finance.migrationRequiredBody}
              </p>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300"
          >
            {errorMsg}
          </div>
        )}

        {/* Navigation Tabs & Period Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={
                  activeTab === tab.id
                    ? 'px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-semibold bg-slate-900 text-white dark:bg-blue-600/20 dark:text-blue-300 border border-slate-900 dark:border-blue-500/40 whitespace-nowrap cursor-pointer'
                    : 'px-3.5 py-2 min-h-[38px] rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent whitespace-nowrap cursor-pointer'
                }
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Reporting period"
              value={period}
              onChange={(e) => setPeriod(e.target.value as PeriodPreset)}
              className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            >
              <option value="today">{t.finance.periodToday}</option>
              <option value="week">{t.finance.periodWeek}</option>
              <option value="month">{t.finance.periodMonth}</option>
              <option value="last_month">{t.finance.periodLastMonth}</option>
              <option value="year">{t.finance.periodYear}</option>
              <option value="custom">{t.finance.periodCustom}</option>
            </select>

            {period === 'custom' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="min-h-[38px] px-2.5 py-1 text-xs font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
                <span className="text-xs text-slate-400">→</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="min-h-[38px] px-2.5 py-1 text-xs font-mono rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={loadAllFinanceData}
                  className="px-3 py-1.5 min-h-[38px] rounded-lg bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                >
                  {t.finance.applyRange}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Loading Skeleton */}
        {loading && !report && !migrationRequired ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse"
              />
            ))}
          </div>
        ) : null}

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && report && (
          <div className="space-y-6">
            {/* Primary Financial Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-xs font-medium">{t.finance.totalBalance}</span>
                  <Wallet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <p className="font-display text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white">
                  {formatCurrency(report.summary.allTimeAvailableBalance, report.currency)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {t.finance.savingsGoalsHeld}:{' '}
                  {formatCurrency(report.summary.allTimeTotalSavingsGoals, report.currency)}
                </p>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-xs font-medium">{t.finance.netIncome}</span>
                  <ArrowDownLeft className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <p className="font-display text-2xl font-semibold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(report.summary.netIncome, report.currency)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {t.finance.totalIncome}: {formatCurrency(report.summary.grossIncome, report.currency)}{' '}
                  · {t.finance.workExpenses}:{' '}
                  {formatCurrency(report.summary.workExpenses, report.currency)}
                </p>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-xs font-medium">{t.finance.totalExpenses}</span>
                  <ArrowUpRight className="w-4 h-4 text-red-600 dark:text-red-400" />
                </div>
                <p className="font-display text-2xl font-semibold font-mono tabular-nums text-red-600 dark:text-red-400">
                  {formatCurrency(report.summary.totalExpenses, report.currency)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {t.finance.personalExpenses}:{' '}
                  {formatCurrency(report.summary.personalExpenses, report.currency)}
                </p>
              </div>

              <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-2">
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span className="text-xs font-medium">{t.finance.netCashSavings}</span>
                  <Landmark className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <p
                  className={
                    report.summary.netCashSavings >= 0
                      ? 'font-display text-2xl font-semibold font-mono tabular-nums text-slate-950 dark:text-white'
                      : 'font-display text-2xl font-semibold font-mono tabular-nums text-red-600 dark:text-red-400'
                  }
                >
                  {formatCurrency(report.summary.netCashSavings, report.currency)}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {t.finance.remainingAvailable}:{' '}
                  {formatCurrency(report.summary.remainingAvailableMoney, report.currency)}
                </p>
              </div>
            </div>

            {/* Current Month Accounting Summary Banner */}
            <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                  {t.finance.currentMonthSummary}
                </h3>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {report.currentMonthSummary.startDate} → {report.currentMonthSummary.endDate}
                </span>
              </div>
              <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">{t.finance.totalIncome}</dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-950 dark:text-white mt-0.5">
                    {formatCurrency(report.currentMonthSummary.grossIncome, report.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">{t.finance.workExpenses}</dt>
                  <dd className="font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 mt-0.5">
                    {formatCurrency(report.currentMonthSummary.workExpenses, report.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">{t.finance.netIncome}</dt>
                  <dd className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {formatCurrency(report.currentMonthSummary.netIncome, report.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    {t.finance.personalExpenses}
                  </dt>
                  <dd className="font-mono tabular-nums font-semibold text-red-600 dark:text-red-400 mt-0.5">
                    {formatCurrency(report.currentMonthSummary.personalExpenses, report.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    {t.finance.savingsGoalsHeld}
                  </dt>
                  <dd className="font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400 mt-0.5">
                    {formatCurrency(report.currentMonthSummary.netSavingsAllocated, report.currency)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    {t.finance.expectedIncome}
                  </dt>
                  <dd className="font-mono tabular-nums font-semibold text-slate-950 dark:text-white mt-0.5">
                    {formatCurrency(report.summary.expectedIncome, report.currency)}
                  </dd>
                </div>
              </dl>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.finance.netIncomeExplainer}
              </p>
            </section>

            {/* Charts */}
            <FinanceCharts
              currency={report.currency}
              monthlySeries={report.monthlySeries}
              expenseBreakdown={report.expenseBreakdown}
            />

            {/* Budget Progress, Savings Progress, Upcoming Bills */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Budgets Preview */}
              <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <PieChart className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                      {t.finance.budgetProgressTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('budgets')}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {t.finance.tabBudgets}
                  </button>
                </div>

                {report.budgets.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.finance.emptyBudgets}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {report.budgets.slice(0, 4).map((b) => (
                      <div key={b.id} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {b.category}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {b.percent_used}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            style={{ width: `${Math.min(100, b.percent_used)}%` }}
                            className={
                              b.status === 'exceeded'
                                ? 'h-full bg-red-600'
                                : b.status === 'approaching_limit'
                                  ? 'h-full bg-amber-500'
                                  : 'h-full bg-emerald-600'
                            }
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Savings Goals Preview */}
              <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Target className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                      {t.finance.savingsProgressTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('savings')}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {t.finance.tabSavings}
                  </button>
                </div>

                {report.savingsGoals.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.finance.emptyGoals}
                  </p>
                ) : (
                  <div className="space-y-3">
                    {report.savingsGoals.slice(0, 4).map((g) => (
                      <div key={g.id} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {g.name}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                            {g.percent_complete}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            style={{ width: `${Math.min(100, g.percent_complete)}%` }}
                            className="h-full bg-blue-600 dark:bg-blue-500"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Upcoming Bills Preview */}
              <section className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                      {t.finance.upcomingBillsTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('recurring')}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    {t.finance.tabRecurring}
                  </button>
                </div>

                {report.upcomingBills.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {t.finance.emptyRecurring}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                    {report.upcomingBills.slice(0, 4).map((bill) => (
                      <li
                        key={bill.id}
                        className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {bill.title}
                          </p>
                          <p className="font-mono text-slate-500 dark:text-slate-400">
                            {bill.next_due_date}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-slate-950 dark:text-white shrink-0">
                          {formatCurrency(bill.amount_num, bill.currency)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Real Gemini AI Financial Insights */}
            <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                    {t.finance.aiInsightsTitle}
                  </h3>
                </div>

                <div className="flex flex-1 sm:max-w-md items-center gap-2">
                  <input
                    type="text"
                    maxLength={500}
                    value={insightsQuestion}
                    onChange={(e) => setInsightsQuestion(e.target.value)}
                    placeholder={t.finance.aiInsightsQuestionPlaceholder}
                    className="flex-1 min-h-[38px] px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={insightsLoading}
                    onClick={handleAnalyzeInsights}
                    className="px-4 py-2 min-h-[38px] rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {insightsLoading
                      ? t.finance.aiInsightsRefreshing
                      : t.finance.aiInsightsButton}
                  </button>
                </div>
              </div>

              {insightsError && (
                <p className="text-xs text-red-600 dark:text-red-400" role="alert">
                  {insightsError}
                </p>
              )}

              {!insights ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t.finance.aiInsightsEmpty}
                </p>
              ) : (
                <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                    {insights.summary}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {insights.highlights.length > 0 && (
                      <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-2">
                        <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
                          {insights.highlights.map((h, i) => (
                            <li key={i}>{h}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {insights.actionableSteps.length > 0 && (
                      <div className="p-4 rounded-lg bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-500/30 space-y-2">
                        <ul className="space-y-1.5 text-xs text-slate-800 dark:text-slate-200 list-disc pl-4">
                          {insights.actionableSteps.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Recent Transactions */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                  {t.finance.recentTransactionsTitle}
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('transactions')}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {t.finance.tabTransactions}
                </button>
              </div>
              {report.recentTransactions.length === 0 ? (
                <p className="p-6 text-sm text-slate-500 dark:text-slate-400">
                  {t.finance.emptyTransactions}
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                  {report.recentTransactions.slice(0, 6).map((tx) => {
                    const isIncome = tx.kind === 'income';
                    return (
                      <li
                        key={tx.id}
                        className="px-5 py-3 flex items-center justify-between gap-4 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {tx.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono">{tx.transaction_date}</span> · {tx.category}
                            {tx.is_work_expense ? ` · ${t.finance.workExpenseBadge}` : ''}
                            {tx.status === 'expected' ? ` · ${t.finance.expectedBadge}` : ''}
                          </p>
                        </div>
                        <span
                          className={
                            isIncome
                              ? 'font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 shrink-0'
                              : 'font-mono tabular-nums font-semibold text-red-600 dark:text-red-400 shrink-0'
                          }
                        >
                          {isIncome ? '+' : '-'}
                          {formatCurrency(tx.amount, tx.currency)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: TRANSACTIONS */}
        {activeTab === 'transactions' && (
          <TransactionsTab
            currency={activeCurrency}
            transactions={transactions}
            loading={loading}
            onAddIncome={() =>
              setTxModalState({ open: true, initialKind: 'income', editing: null })
            }
            onAddExpense={() =>
              setTxModalState({ open: true, initialKind: 'expense', editing: null })
            }
            onEdit={(tx) =>
              setTxModalState({ open: true, initialKind: tx.kind, editing: tx })
            }
            onMarkReceived={async (tx) => {
              if (!session?.access_token) return;
              await markIncomeReceived(session.access_token, tx.id);
              await loadAllFinanceData();
            }}
            onDelete={async (txId) => {
              if (!session?.access_token) return;
              await deleteTransaction(session.access_token, txId);
              await loadAllFinanceData();
            }}
          />
        )}

        {/* TAB 3: BUDGETS */}
        {activeTab === 'budgets' && report && (
          <BudgetsTab
            currency={activeCurrency}
            budgets={report.budgets}
            budgetTotals={report.budgetTotals}
            smartPlan={report.smartVariableIncomePlan}
            customCategories={customCategories}
            onSaveBudget={async (payload) => {
              if (!session?.access_token) return;
              await saveBudget(session.access_token, payload);
              await loadAllFinanceData();
            }}
            onDeleteBudget={async (budgetId) => {
              if (!session?.access_token) return;
              await deleteBudget(session.access_token, budgetId);
              await loadAllFinanceData();
            }}
          />
        )}

        {/* TAB 4: SAVINGS & EMERGENCY FUND */}
        {activeTab === 'savings' && report && (
          <SavingsTab
            currency={activeCurrency}
            timezone={timezone}
            goals={report.savingsGoals}
            contributions={contributions}
            emergencyFund={report.emergencyFund}
            onCreateGoal={async (payload) => {
              if (!session?.access_token) return;
              await createSavingsGoal(session.access_token, payload);
              await loadAllFinanceData();
            }}
            onUpdateGoalStatus={async (goalId, status) => {
              if (!session?.access_token) return;
              await updateSavingsGoal(session.access_token, goalId, { status });
              await loadAllFinanceData();
            }}
            onContribute={async (goalId, payload) => {
              if (!session?.access_token) return;
              await contributeToSavingsGoal(session.access_token, goalId, payload);
              await loadAllFinanceData();
            }}
            onWithdraw={async (goalId, payload) => {
              if (!session?.access_token) return;
              await withdrawFromSavingsGoal(session.access_token, goalId, payload);
              await loadAllFinanceData();
            }}
            onDeleteGoal={async (goalId) => {
              if (!session?.access_token) return;
              await deleteSavingsGoal(session.access_token, goalId);
              await loadAllFinanceData();
            }}
            onUpdateEmergencyFund={async (payload) => {
              if (!session?.access_token) return;
              await updateEmergencyFundSettings(session.access_token, payload);
              await loadAllFinanceData();
            }}
          />
        )}

        {/* TAB 5: RECURRING & BILLS */}
        {activeTab === 'recurring' && report && (
          <RecurringTab
            currency={activeCurrency}
            timezone={timezone}
            items={recurringItems}
            goals={report.savingsGoals}
            onCreate={async (payload) => {
              if (!session?.access_token) return;
              await createRecurringItem(session.access_token, payload);
              await loadAllFinanceData();
            }}
            onUpdateStatus={async (itemId, status) => {
              if (!session?.access_token) return;
              await updateRecurringItem(session.access_token, itemId, { status });
              await loadAllFinanceData();
            }}
            onDelete={async (itemId) => {
              if (!session?.access_token) return;
              await deleteRecurringItem(session.access_token, itemId);
              await loadAllFinanceData();
            }}
            onProcessDue={async () => {
              if (!session?.access_token) return;
              await processDueRecurringItems(session.access_token);
              await loadAllFinanceData();
            }}
          />
        )}

        {/* TAB 6: DEBTS */}
        {activeTab === 'debts' && report && (
          <DebtsTab
            currency={activeCurrency}
            timezone={timezone}
            todayYmd={report.todayYmd}
            debts={debts}
            repayments={repayments}
            debtsSummary={report.debtsSummary}
            onCreateDebt={async (payload) => {
              if (!session?.access_token) return;
              await createDebtRecord(session.access_token, payload);
              await loadAllFinanceData();
            }}
            onRecordRepayment={async (debtId, payload) => {
              if (!session?.access_token) return;
              await recordDebtRepayment(session.access_token, debtId, payload);
              await loadAllFinanceData();
            }}
            onDeleteDebt={async (debtId) => {
              if (!session?.access_token) return;
              await deleteDebtRecord(session.access_token, debtId);
              await loadAllFinanceData();
            }}
          />
        )}

        {/* TAB 7: REPORTS & EXPORTS */}
        {activeTab === 'reports' && report && (
          <ReportsTab report={report} onExportCsv={handleExportCsv} />
        )}

        <p className="text-xs text-slate-500 dark:text-slate-400 pt-2">
          {t.finance.bookkeepingDisclaimer}
        </p>
      </div>

      {/* Shared Income / Expense Modal */}
      {txModalState.open && (
        <TransactionModal
          initialKind={txModalState.initialKind}
          editingTransaction={txModalState.editing}
          defaultCurrency={activeCurrency}
          timezone={timezone}
          customCategories={customCategories}
          onCreateCategory={async (payload) => {
            if (!session?.access_token) throw new Error('Unauthorized');
            const created = await createFinanceCategory(session.access_token, payload);
            setCustomCategories((prev) => [...prev, created]);
            return created;
          }}
          onSave={handleSaveTransaction}
          onClose={() => setTxModalState({ open: false, initialKind: 'expense', editing: null })}
        />
      )}
    </DashboardLayout>
  );
}
