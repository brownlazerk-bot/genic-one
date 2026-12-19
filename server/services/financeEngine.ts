import { getSafeTimezone, getZonedParts } from './productivityService.ts';

export type SupportedCurrency =
  | 'RWF'
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'KES'
  | 'UGX'
  | 'TZS'
  | 'BIF'
  | 'CAD'
  | 'ZAR';

export type PeriodPreset = 'today' | 'week' | 'month' | 'last_month' | 'year' | 'custom';

export interface StoredFinancePreferences {
  id?: string;
  user_id: string;
  default_currency: SupportedCurrency;
  budget_rollover_mode: 'reset' | 'carry_forward';
  essential_monthly_estimate: number | null;
  emergency_target_months: number;
  emergency_target_amount: number | null;
  finance_reminders_enabled: boolean;
}

export interface StoredFinanceTransaction {
  id: string;
  user_id: string;
  kind: 'income' | 'expense';
  title: string;
  amount: number | string;
  currency: string;
  category: string;
  source_or_payee: string;
  payment_method: 'cash' | 'mobile_money' | 'bank' | 'card' | 'other';
  is_work_expense: boolean;
  is_essential: boolean;
  status: 'completed' | 'expected';
  transaction_date: string;
  notes: string;
  recurring_item_id: string | null;
  dedupe_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredFinanceBudget {
  id: string;
  user_id: string;
  category: string;
  period_type: 'monthly' | 'weekly';
  amount: number | string;
  currency: string;
  carry_forward: boolean;
  alert_threshold_pct: number;
  is_active: boolean;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface StoredSavingsGoal {
  id: string;
  user_id: string;
  name: string;
  goal_type: 'standard' | 'emergency_fund';
  target_amount: number | string;
  current_amount: number | string;
  currency: string;
  target_date: string | null;
  priority: 'low' | 'medium' | 'high';
  description: string;
  status: 'active' | 'paused' | 'completed';
  created_at: string;
  updated_at: string;
}

export interface StoredSavingsContribution {
  id: string;
  user_id: string;
  goal_id: string;
  entry_type: 'contribution' | 'withdrawal';
  amount: number | string;
  currency: string;
  note: string;
  contributed_date: string;
  recurring_item_id: string | null;
  created_at: string;
}

export interface StoredRecurringFinancialItem {
  id: string;
  user_id: string;
  kind: 'income' | 'expense' | 'bill' | 'subscription' | 'savings_contribution';
  title: string;
  amount: number | string;
  currency: string;
  category: string;
  source_or_payee: string;
  payment_method: 'cash' | 'mobile_money' | 'bank' | 'card' | 'other';
  is_work_expense: boolean;
  is_essential: boolean;
  goal_id: string | null;
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
  interval_count: number;
  next_due_date: string;
  last_processed_date: string | null;
  reminder_days_before: number;
  auto_create_transaction: boolean;
  status: 'active' | 'paused' | 'cancelled';
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface StoredFinancialDebt {
  id: string;
  user_id: string;
  direction: 'i_owe' | 'owed_to_me';
  counterparty_name: string;
  title: string;
  original_amount: number | string;
  remaining_amount: number | string;
  currency: string;
  due_date: string | null;
  status: 'active' | 'partially_paid' | 'paid_off';
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface StoredDebtRepayment {
  id: string;
  user_id: string;
  debt_id: string;
  amount: number | string;
  currency: string;
  repayment_date: string;
  payment_method: 'cash' | 'mobile_money' | 'bank' | 'card' | 'other';
  note: string;
  created_at: string;
}

export const DEFAULT_INCOME_CATEGORIES = [
  'Salary',
  'Business',
  'Freelance',
  'Driving / Transport',
  'Delivery',
  'Commission',
  'Gifts',
  'Investments',
  'Other',
] as const;

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Food',
  'Transport',
  'Rent',
  'Internet',
  'Electricity',
  'Water',
  'Education',
  'Healthcare',
  'Family',
  'Business',
  'Entertainment',
  'Shopping',
  'Debt repayment',
  'Savings contribution',
  'Other',
] as const;

export const ESSENTIAL_CATEGORY_NAMES = new Set([
  'Food',
  'Transport',
  'Rent',
  'Internet',
  'Electricity',
  'Water',
  'Healthcare',
  'Education',
  'Family',
]);

export const CURRENCY_DECIMALS: Record<string, number> = {
  RWF: 0,
  BIF: 0,
  UGX: 0,
  KES: 2,
  TZS: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  CAD: 2,
  ZAR: 2,
};

// Exact integer arithmetic scaled by 100 (cents) across all calculations so no IEEE-754 float drift occurs
export function toScaledCents(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromScaledCents(cents: number, decimals = 2): number {
  const factor = decimals === 0 ? 1 : Math.pow(10, decimals);
  return Math.round((cents / 100) * factor) / factor;
}

export function getCurrencyDecimals(currency: string): number {
  return CURRENCY_DECIMALS[currency.toUpperCase()] ?? 2;
}

export function normalizeMoney(value: number | string | null | undefined, currency: string): number {
  return fromScaledCents(toScaledCents(value), getCurrencyDecimals(currency));
}

export function formatMoneyText(amount: number, currency: string): string {
  const decimals = getCurrencyDecimals(currency);
  const rounded = normalizeMoney(amount, currency);
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(rounded);
  return `${currency} ${formatted}`;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatYmd(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function parseYmdStrict(ymd: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() + 1 !== month ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function addDaysYmd(ymd: string, days: number): string {
  const p = parseYmdStrict(ymd);
  if (!p) return ymd;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
  return formatYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function advanceRecurringYmd(
  ymd: string,
  frequency: StoredRecurringFinancialItem['frequency'],
  intervalCount = 1
): string {
  const p = parseYmdStrict(ymd);
  if (!p) return ymd;
  const step = Math.max(1, Math.min(365, Math.round(intervalCount)));

  if (frequency === 'daily' || frequency === 'custom') {
    return addDaysYmd(ymd, step);
  }
  if (frequency === 'weekly') {
    return addDaysYmd(ymd, step * 7);
  }
  if (frequency === 'monthly') {
    const totalMonths = p.year * 12 + (p.month - 1) + step;
    const year = Math.floor(totalMonths / 12);
    const monthIndex = totalMonths % 12;
    const maxDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    return formatYmd(year, monthIndex + 1, Math.min(p.day, maxDay));
  }
  // yearly
  const targetYear = p.year + step;
  const maxDay = new Date(Date.UTC(targetYear, p.month, 0)).getUTCDate();
  return formatYmd(targetYear, p.month, Math.min(p.day, maxDay));
}

export function getTodayYmdInTimezone(timezone: string, now: Date = new Date()): string {
  const tz = getSafeTimezone(timezone);
  const parts = getZonedParts(now, tz);
  return formatYmd(parts.year, parts.month, parts.day);
}

export function getMonthBoundsYmd(year: number, month: number): { startYmd: string; endYmd: string } {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startYmd: formatYmd(year, month, 1),
    endYmd: formatYmd(year, month, lastDay),
  };
}

export function getPreviousMonthBoundsYmd(year: number, month: number): { startYmd: string; endYmd: string } {
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  return getMonthBoundsYmd(prevYear, prevMonth);
}

export function getWeekBoundsYmd(todayYmd: string): { startYmd: string; endYmd: string } {
  const p = parseYmdStrict(todayYmd);
  if (!p) return { startYmd: todayYmd, endYmd: todayYmd };
  const dt = new Date(Date.UTC(p.year, p.month - 1, p.day));
  const dayOfWeek = dt.getUTCDay(); // 0=Sun..6=Sat -> start Monday
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const startYmd = addDaysYmd(todayYmd, diffToMonday);
  const endYmd = addDaysYmd(startYmd, 6);
  return { startYmd, endYmd };
}

export function resolveFinancePeriodRange(params: {
  preset?: PeriodPreset;
  startDate?: string;
  endDate?: string;
  timezone: string;
  now?: Date;
}): {
  preset: PeriodPreset;
  startDate: string;
  endDate: string;
  todayYmd: string;
} {
  const tz = getSafeTimezone(params.timezone);
  const now = params.now || new Date();
  const parts = getZonedParts(now, tz);
  const todayYmd = formatYmd(parts.year, parts.month, parts.day);
  const preset: PeriodPreset = params.preset || 'month';

  if (preset === 'today') {
    return { preset, startDate: todayYmd, endDate: todayYmd, todayYmd };
  }
  if (preset === 'week') {
    const wk = getWeekBoundsYmd(todayYmd);
    return { preset, startDate: wk.startYmd, endDate: wk.endYmd, todayYmd };
  }
  if (preset === 'last_month') {
    const pm = getPreviousMonthBoundsYmd(parts.year, parts.month);
    return { preset, startDate: pm.startYmd, endDate: pm.endYmd, todayYmd };
  }
  if (preset === 'year') {
    return {
      preset,
      startDate: formatYmd(parts.year, 1, 1),
      endDate: formatYmd(parts.year, 12, 31),
      todayYmd,
    };
  }
  if (preset === 'custom' && params.startDate && params.endDate) {
    const s = parseYmdStrict(params.startDate);
    const e = parseYmdStrict(params.endDate);
    if (s && e) {
      return params.startDate <= params.endDate
        ? { preset, startDate: params.startDate, endDate: params.endDate, todayYmd }
        : { preset, startDate: params.endDate, endDate: params.startDate, todayYmd };
    }
  }

  const m = getMonthBoundsYmd(parts.year, parts.month);
  return { preset: 'month', startDate: m.startYmd, endDate: m.endYmd, todayYmd };
}

export interface BudgetStatusReport {
  id: string;
  category: string;
  period_type: 'monthly' | 'weekly';
  currency: string;
  base_amount: number;
  carry_forward_enabled: boolean;
  carry_forward_added: number;
  effective_limit: number;
  actual_spent: number;
  remaining: number;
  percent_used: number;
  alert_threshold_pct: number;
  status: 'on_track' | 'approaching_limit' | 'exceeded';
  is_active: boolean;
  notes: string;
  period_start: string;
  period_end: string;
}

export interface CategoryBreakdownItem {
  category: string;
  total: number;
  work_total: number;
  personal_total: number;
  percent: number;
  count: number;
}

export interface MonthlyChartPoint {
  monthKey: string;
  label: string;
  income: number;
  workExpenses: number;
  personalExpenses: number;
  totalExpenses: number;
  netIncome: number;
  netCashflow: number;
}

export interface FinanceDashboardReport {
  currency: string;
  availableCurrencies: string[];
  timezone: string;
  todayYmd: string;
  period: {
    preset: PeriodPreset;
    startDate: string;
    endDate: string;
  };
  summary: {
    allTimeAvailableBalance: number;
    allTimeTotalSavingsGoals: number;
    allTimeNetWorth: number;
    grossIncome: number;
    expectedIncome: number;
    workExpenses: number;
    netIncome: number;
    personalExpenses: number;
    totalExpenses: number;
    savingsAllocatedPeriod: number;
    savingsWithdrawnPeriod: number;
    netSavingsAllocatedPeriod: number;
    debtRepaidOutPeriod: number;
    debtCollectedInPeriod: number;
    netCashSavings: number;
    remainingAvailableMoney: number;
    savingsRatePct: number;
  };
  currentMonthSummary: {
    startDate: string;
    endDate: string;
    grossIncome: number;
    workExpenses: number;
    netIncome: number;
    personalExpenses: number;
    totalExpenses: number;
    netSavingsAllocated: number;
    remainingAvailableMoney: number;
  };
  budgets: BudgetStatusReport[];
  budgetTotals: {
    totalPlanned: number;
    totalActual: number;
    totalRemaining: number;
    percentUsed: number;
  };
  savingsGoals: Array<
    StoredSavingsGoal & {
      target_amount_num: number;
      current_amount_num: number;
      remaining_amount: number;
      percent_complete: number;
    }
  >;
  emergencyFund: {
    goalId: string | null;
    currentAmount: number;
    estimatedEssentialMonthly: number;
    estimatedFromHistoryMonthly: number;
    targetMonths: number;
    recommendedTarget: number;
    configuredTarget: number;
    monthsCovered: number;
    percentComplete: number;
  };
  debtsSummary: {
    totalIOweRemaining: number;
    totalOwedToMeRemaining: number;
    activeIOweCount: number;
    activeOwedToMeCount: number;
    overdueCount: number;
  };
  upcomingBills: Array<
    StoredRecurringFinancialItem & {
      amount_num: number;
      days_until_due: number;
      is_due_soon: boolean;
      is_overdue: boolean;
    }
  >;
  recentTransactions: StoredFinanceTransaction[];
  expenseBreakdown: CategoryBreakdownItem[];
  incomeBreakdown: CategoryBreakdownItem[];
  monthlySeries: MonthlyChartPoint[];
  smartVariableIncomePlan: {
    basisNetIncome: number;
    essentialsBudgetTarget: number;
    recommendedSavingsAllocation: number;
    recommendedDebtAllocation: number;
    flexiblePersonalAllowance: number;
    incomeVariabilityNote: string;
  };
}

export function computeFinanceDashboardReport(params: {
  currency: string;
  timezone: string;
  periodPreset: PeriodPreset;
  startDate?: string;
  endDate?: string;
  preferences: StoredFinancePreferences;
  transactions: StoredFinanceTransaction[];
  budgets: StoredFinanceBudget[];
  goals: StoredSavingsGoal[];
  contributions: StoredSavingsContribution[];
  recurringItems: StoredRecurringFinancialItem[];
  debts: StoredFinancialDebt[];
  debtRepayments: StoredDebtRepayment[];
  now?: Date;
}): FinanceDashboardReport {
  const tz = getSafeTimezone(params.timezone);
  const now = params.now || new Date();
  const decimals = getCurrencyDecimals(params.currency);
  const resolved = resolveFinancePeriodRange({
    preset: params.periodPreset,
    startDate: params.startDate,
    endDate: params.endDate,
    timezone: tz,
    now,
  });

  const allCurrencySet = new Set<string>([params.currency]);
  for (const tx of params.transactions) allCurrencySet.add(tx.currency);
  for (const b of params.budgets) allCurrencySet.add(b.currency);
  for (const g of params.goals) allCurrencySet.add(g.currency);
  for (const r of params.recurringItems) allCurrencySet.add(r.currency);
  for (const d of params.debts) allCurrencySet.add(d.currency);

  const txInCurrency = params.transactions.filter((t) => t.currency === params.currency);
  const contribInCurrency = params.contributions.filter((c) => c.currency === params.currency);
  const goalsInCurrency = params.goals.filter((g) => g.currency === params.currency);
  const debtsInCurrency = params.debts.filter((d) => d.currency === params.currency);
  const repaymentsInCurrency = params.debtRepayments.filter((r) => r.currency === params.currency);
  const budgetsInCurrency = params.budgets.filter((b) => b.currency === params.currency);
  const recurringInCurrency = params.recurringItems.filter((r) => r.currency === params.currency);

  const debtDirectionMap = new Map<string, 'i_owe' | 'owed_to_me'>();
  for (const d of debtsInCurrency) debtDirectionMap.set(d.id, d.direction);

  // All-time available balance & goal holdings (zero double-counting)
  let allTimeIncomeCents = 0;
  let allTimeExpensesCents = 0;
  for (const tx of txInCurrency) {
    if (tx.status !== 'completed') continue;
    const cents = toScaledCents(tx.amount);
    if (tx.kind === 'income') allTimeIncomeCents += cents;
    else allTimeExpensesCents += cents;
  }

  let allTimeGoalsCurrentCents = 0;
  for (const g of goalsInCurrency) {
    allTimeGoalsCurrentCents += toScaledCents(g.current_amount);
  }

  let allTimeDebtNetCents = 0;
  for (const rep of repaymentsInCurrency) {
    const dir = debtDirectionMap.get(rep.debt_id);
    const cents = toScaledCents(rep.amount);
    if (dir === 'owed_to_me') allTimeDebtNetCents += cents;
    else if (dir === 'i_owe') allTimeDebtNetCents -= cents;
  }

  const allTimeAvailableCents =
    allTimeIncomeCents - allTimeExpensesCents - allTimeGoalsCurrentCents + allTimeDebtNetCents;
  const allTimeNetWorthCents = allTimeAvailableCents + allTimeGoalsCurrentCents;

  // Helper to compute exact metrics for any [rangeStart, rangeEnd] YMD window
  const summarizeWindow = (rangeStart: string, rangeEnd: string) => {
    let grossIncomeCents = 0;
    let expectedIncomeCents = 0;
    let workExpensesCents = 0;
    let personalExpensesCents = 0;

    for (const tx of txInCurrency) {
      if (tx.transaction_date < rangeStart || tx.transaction_date > rangeEnd) continue;
      const cents = toScaledCents(tx.amount);
      if (tx.kind === 'income') {
        if (tx.status === 'completed') grossIncomeCents += cents;
        else expectedIncomeCents += cents;
      } else if (tx.status === 'completed') {
        if (tx.is_work_expense) workExpensesCents += cents;
        else personalExpensesCents += cents;
      }
    }

    let savingsAllocatedCents = 0;
    let savingsWithdrawnCents = 0;
    for (const c of contribInCurrency) {
      if (c.contributed_date < rangeStart || c.contributed_date > rangeEnd) continue;
      const cents = toScaledCents(c.amount);
      if (c.entry_type === 'contribution') savingsAllocatedCents += cents;
      else savingsWithdrawnCents += cents;
    }

    let debtRepaidOutCents = 0;
    let debtCollectedInCents = 0;
    for (const rep of repaymentsInCurrency) {
      if (rep.repayment_date < rangeStart || rep.repayment_date > rangeEnd) continue;
      const dir = debtDirectionMap.get(rep.debt_id);
      const cents = toScaledCents(rep.amount);
      if (dir === 'i_owe') debtRepaidOutCents += cents;
      else if (dir === 'owed_to_me') debtCollectedInCents += cents;
    }

    const netIncomeCents = grossIncomeCents - workExpensesCents;
    const totalExpensesCents = workExpensesCents + personalExpensesCents;
    const netSavingsAllocatedCents = savingsAllocatedCents - savingsWithdrawnCents;
    const netCashSavingsCents = netIncomeCents - personalExpensesCents;
    const remainingAvailableCents =
      netCashSavingsCents - netSavingsAllocatedCents + debtCollectedInCents - debtRepaidOutCents;

    return {
      grossIncomeCents,
      expectedIncomeCents,
      workExpensesCents,
      netIncomeCents,
      personalExpensesCents,
      totalExpensesCents,
      savingsAllocatedCents,
      savingsWithdrawnCents,
      netSavingsAllocatedCents,
      debtRepaidOutCents,
      debtCollectedInCents,
      netCashSavingsCents,
      remainingAvailableCents,
    };
  };

  const periodTotals = summarizeWindow(resolved.startDate, resolved.endDate);
  const parts = getZonedParts(now, tz);
  const currentMonthBounds = getMonthBoundsYmd(parts.year, parts.month);
  const prevMonthBounds = getPreviousMonthBoundsYmd(parts.year, parts.month);
  const currentWeekBounds = getWeekBoundsYmd(resolved.todayYmd);
  const currentMonthTotals = summarizeWindow(currentMonthBounds.startYmd, currentMonthBounds.endYmd);

  const savingsRatePct =
    periodTotals.netIncomeCents > 0
      ? Math.round(((periodTotals.netCashSavingsCents / periodTotals.netIncomeCents) * 100) * 10) / 10
      : 0;

  // Budgets calculation (supports monthly with carry-forward + weekly)
  const sumCategoryExpenseCents = (category: string, startYmd: string, endYmd: string): number => {
    const catLower = category.trim().toLowerCase();
    let total = 0;
    for (const tx of txInCurrency) {
      if (tx.kind !== 'expense' || tx.status !== 'completed') continue;
      if (tx.transaction_date < startYmd || tx.transaction_date > endYmd) continue;
      if (tx.category.trim().toLowerCase() === catLower) {
        total += toScaledCents(tx.amount);
      }
    }
    return total;
  };

  let totalBudgetPlannedCents = 0;
  let totalBudgetActualCents = 0;
  const budgetReports: BudgetStatusReport[] = budgetsInCurrency.map((b) => {
    const baseCents = toScaledCents(b.amount);
    const bounds = b.period_type === 'weekly' ? currentWeekBounds : currentMonthBounds;
    const useCarry =
      b.period_type === 'monthly' &&
      (b.carry_forward || params.preferences.budget_rollover_mode === 'carry_forward');

    let carryForwardCents = 0;
    if (useCarry) {
      const prevSpentCents = sumCategoryExpenseCents(
        b.category,
        prevMonthBounds.startYmd,
        prevMonthBounds.endYmd
      );
      // Only carry forward positive unspent surplus when user had transactions before or active budget
      if (prevSpentCents > 0 && baseCents > prevSpentCents) {
        carryForwardCents = baseCents - prevSpentCents;
      }
    }

    const effectiveCents = baseCents + carryForwardCents;
    const actualCents = sumCategoryExpenseCents(b.category, bounds.startYmd, bounds.endYmd);
    const remainingCents = effectiveCents - actualCents;
    const percentUsed =
      effectiveCents > 0 ? Math.round(((actualCents / effectiveCents) * 100) * 10) / 10 : 0;

    let status: BudgetStatusReport['status'] = 'on_track';
    if (actualCents > effectiveCents) {
      status = 'exceeded';
    } else if (percentUsed >= b.alert_threshold_pct) {
      status = 'approaching_limit';
    }

    if (b.is_active) {
      totalBudgetPlannedCents += effectiveCents;
      totalBudgetActualCents += actualCents;
    }

    return {
      id: b.id,
      category: b.category,
      period_type: b.period_type,
      currency: b.currency,
      base_amount: fromScaledCents(baseCents, decimals),
      carry_forward_enabled: useCarry,
      carry_forward_added: fromScaledCents(carryForwardCents, decimals),
      effective_limit: fromScaledCents(effectiveCents, decimals),
      actual_spent: fromScaledCents(actualCents, decimals),
      remaining: fromScaledCents(remainingCents, decimals),
      percent_used: percentUsed,
      alert_threshold_pct: b.alert_threshold_pct,
      status,
      is_active: b.is_active,
      notes: b.notes,
      period_start: bounds.startYmd,
      period_end: bounds.endYmd,
    };
  });

  // Expense & Income category breakdowns for selected period
  const buildBreakdown = (kind: 'income' | 'expense'): CategoryBreakdownItem[] => {
    const map = new Map<
      string,
      { totalCents: number; workCents: number; personalCents: number; count: number }
    >();
    let grandTotalCents = 0;

    for (const tx of txInCurrency) {
      if (tx.kind !== kind || tx.status !== 'completed') continue;
      if (tx.transaction_date < resolved.startDate || tx.transaction_date > resolved.endDate) {
        continue;
      }
      const cents = toScaledCents(tx.amount);
      grandTotalCents += cents;
      const existing = map.get(tx.category) || {
        totalCents: 0,
        workCents: 0,
        personalCents: 0,
        count: 0,
      };
      existing.totalCents += cents;
      if (kind === 'expense') {
        if (tx.is_work_expense) existing.workCents += cents;
        else existing.personalCents += cents;
      }
      existing.count += 1;
      map.set(tx.category, existing);
    }

    return Array.from(map.entries())
      .map(([category, info]) => ({
        category,
        total: fromScaledCents(info.totalCents, decimals),
        work_total: fromScaledCents(info.workCents, decimals),
        personal_total: fromScaledCents(info.personalCents, decimals),
        percent:
          grandTotalCents > 0
            ? Math.round(((info.totalCents / grandTotalCents) * 100) * 10) / 10
            : 0,
        count: info.count,
      }))
      .sort((a, b) => b.total - a.total);
  };

  // Monthly 6-month trend series ending at current month
  const monthlySeries: MonthlyChartPoint[] = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const totalMonths = parts.year * 12 + (parts.month - 1) - offset;
    const mYear = Math.floor(totalMonths / 12);
    const mMonth = (totalMonths % 12) + 1;
    const mb = getMonthBoundsYmd(mYear, mMonth);
    const win = summarizeWindow(mb.startYmd, mb.endYmd);
    const label = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      year: '2-digit',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(mYear, mMonth - 1, 15)));

    monthlySeries.push({
      monthKey: `${mYear}-${pad2(mMonth)}`,
      label,
      income: fromScaledCents(win.grossIncomeCents, decimals),
      workExpenses: fromScaledCents(win.workExpensesCents, decimals),
      personalExpenses: fromScaledCents(win.personalExpensesCents, decimals),
      totalExpenses: fromScaledCents(win.totalExpensesCents, decimals),
      netIncome: fromScaledCents(win.netIncomeCents, decimals),
      netCashflow: fromScaledCents(win.netCashSavingsCents, decimals),
    });
  }

  // Savings goals enrichment & Emergency fund estimation
  const enrichedGoals = goalsInCurrency.map((g) => {
    const targetCents = toScaledCents(g.target_amount);
    const currentCents = toScaledCents(g.current_amount);
    const remainingCents = Math.max(0, targetCents - currentCents);
    const pct =
      targetCents > 0 ? Math.min(100, Math.round(((currentCents / targetCents) * 100) * 10) / 10) : 0;
    return {
      ...g,
      target_amount_num: fromScaledCents(targetCents, decimals),
      current_amount_num: fromScaledCents(currentCents, decimals),
      remaining_amount: fromScaledCents(remainingCents, decimals),
      percent_complete: pct,
    };
  });

  // Estimate essential monthly spending from trailing 90 days essential expenses (or active essential budgets)
  const ninetyDaysAgoYmd = addDaysYmd(resolved.todayYmd, -89);
  const essentialMonthTotals = new Map<string, number>();
  for (const tx of txInCurrency) {
    if (tx.kind !== 'expense' || tx.status !== 'completed' || tx.is_work_expense) continue;
    if (tx.transaction_date < ninetyDaysAgoYmd || tx.transaction_date > resolved.todayYmd) continue;
    const isEssential = tx.is_essential || ESSENTIAL_CATEGORY_NAMES.has(tx.category);
    if (!isEssential) continue;
    const mk = tx.transaction_date.slice(0, 7);
    essentialMonthTotals.set(mk, (essentialMonthTotals.get(mk) || 0) + toScaledCents(tx.amount));
  }

  let estimatedHistoryEssentialCents = 0;
  if (essentialMonthTotals.size > 0) {
    const sum = Array.from(essentialMonthTotals.values()).reduce((a, b) => a + b, 0);
    estimatedHistoryEssentialCents = Math.round(sum / essentialMonthTotals.size);
  } else {
    // Fallback to active monthly essential budgets if no expense history yet
    for (const b of budgetsInCurrency) {
      if (b.is_active && b.period_type === 'monthly' && ESSENTIAL_CATEGORY_NAMES.has(b.category)) {
        estimatedHistoryEssentialCents += toScaledCents(b.amount);
      }
    }
  }

  const emergencyGoal = enrichedGoals.find((g) => g.goal_type === 'emergency_fund') || null;
  const userEstimateCents =
    params.preferences.essential_monthly_estimate !== null &&
    params.preferences.essential_monthly_estimate !== undefined
      ? toScaledCents(params.preferences.essential_monthly_estimate)
      : estimatedHistoryEssentialCents;
  const targetMonths = params.preferences.emergency_target_months || 3;
  const recommendedEmergencyCents = userEstimateCents * targetMonths;
  const configuredEmergencyCents = emergencyGoal
    ? toScaledCents(emergencyGoal.target_amount)
    : params.preferences.emergency_target_amount
      ? toScaledCents(params.preferences.emergency_target_amount)
      : recommendedEmergencyCents;
  const emergencyCurrentCents = emergencyGoal ? toScaledCents(emergencyGoal.current_amount) : 0;
  const monthsCovered =
    userEstimateCents > 0
      ? Math.round(((emergencyCurrentCents / userEstimateCents) * 10) ) / 10
      : 0;
  const emergencyPct =
    configuredEmergencyCents > 0
      ? Math.min(100, Math.round(((emergencyCurrentCents / configuredEmergencyCents) * 100) * 10) / 10)
      : 0;

  // Debts summary
  let totalIOweCents = 0;
  let totalOwedToMeCents = 0;
  let activeIOweCount = 0;
  let activeOwedToMeCount = 0;
  let overdueDebtCount = 0;
  for (const d of debtsInCurrency) {
    if (d.status === 'paid_off') continue;
    const remCents = toScaledCents(d.remaining_amount);
    if (d.direction === 'i_owe') {
      totalIOweCents += remCents;
      activeIOweCount += 1;
    } else {
      totalOwedToMeCents += remCents;
      activeOwedToMeCount += 1;
    }
    if (d.due_date && d.due_date < resolved.todayYmd) {
      overdueDebtCount += 1;
    }
  }

  // Upcoming bills & recurring items sorted by due date
  const todayUtcMs = Date.parse(`${resolved.todayYmd}T00:00:00Z`);
  const upcomingBills = recurringInCurrency
    .filter((item) => item.status === 'active')
    .map((item) => {
      const dueMs = Date.parse(`${item.next_due_date}T00:00:00Z`);
      const daysUntilDue = Number.isNaN(dueMs) ? 0 : Math.round((dueMs - todayUtcMs) / 86400_000);
      return {
        ...item,
        amount_num: normalizeMoney(item.amount, item.currency),
        days_until_due: daysUntilDue,
        is_due_soon: daysUntilDue >= 0 && daysUntilDue <= Math.max(item.reminder_days_before, 7),
        is_overdue: daysUntilDue < 0,
      };
    })
    .sort((a, b) => a.days_until_due - b.days_until_due);

  // Recent transactions inside selected period (or latest overall if custom)
  const recentTransactions = txInCurrency
    .filter(
      (tx) => tx.transaction_date >= resolved.startDate && tx.transaction_date <= resolved.endDate
    )
    .sort((a, b) => {
      if (a.transaction_date !== b.transaction_date) {
        return b.transaction_date.localeCompare(a.transaction_date);
      }
      return b.created_at.localeCompare(a.created_at);
    })
    .slice(0, 12);

  // Dynamic Smart Plan adapting to current/variable net income
  const basisNetIncomeCents =
    periodTotals.netIncomeCents > 0
      ? periodTotals.netIncomeCents
      : currentMonthTotals.netIncomeCents;
  const essentialsFloorCents =
    userEstimateCents > 0 ? Math.min(basisNetIncomeCents, userEstimateCents) : Math.round(basisNetIncomeCents * 0.5);
  const afterEssentialsCents = Math.max(0, basisNetIncomeCents - essentialsFloorCents);
  const recommendedDebtCents =
    totalIOweCents > 0 ? Math.min(totalIOweCents, Math.round(afterEssentialsCents * 0.35)) : 0;
  const afterDebtCents = Math.max(0, afterEssentialsCents - recommendedDebtCents);
  const hasOpenGoals = enrichedGoals.some((g) => g.status === 'active' && g.remaining_amount > 0);
  const savingsShare = hasOpenGoals || !emergencyGoal || emergencyPct < 100 ? 0.55 : 0.35;
  const recommendedSavingsCents = Math.round(afterDebtCents * savingsShare);
  const flexibleCents = Math.max(0, afterDebtCents - recommendedSavingsCents);

  const variabilityNote =
    basisNetIncomeCents <= 0
      ? 'No net income recorded for this window yet. Log completed income to compute dynamic allocations.'
      : essentialsFloorCents >= basisNetIncomeCents
        ? 'Current net income tightly matches estimated essentials; prioritize core bills and trim discretionary spending until income increases.'
        : 'Allocations dynamically reserve estimated essentials first, then balance debt reduction, savings goals, and flexible personal spending.';

  return {
    currency: params.currency,
    availableCurrencies: Array.from(allCurrencySet),
    timezone: tz,
    todayYmd: resolved.todayYmd,
    period: {
      preset: resolved.preset,
      startDate: resolved.startDate,
      endDate: resolved.endDate,
    },
    summary: {
      allTimeAvailableBalance: fromScaledCents(allTimeAvailableCents, decimals),
      allTimeTotalSavingsGoals: fromScaledCents(allTimeGoalsCurrentCents, decimals),
      allTimeNetWorth: fromScaledCents(allTimeNetWorthCents, decimals),
      grossIncome: fromScaledCents(periodTotals.grossIncomeCents, decimals),
      expectedIncome: fromScaledCents(periodTotals.expectedIncomeCents, decimals),
      workExpenses: fromScaledCents(periodTotals.workExpensesCents, decimals),
      netIncome: fromScaledCents(periodTotals.netIncomeCents, decimals),
      personalExpenses: fromScaledCents(periodTotals.personalExpensesCents, decimals),
      totalExpenses: fromScaledCents(periodTotals.totalExpensesCents, decimals),
      savingsAllocatedPeriod: fromScaledCents(periodTotals.savingsAllocatedCents, decimals),
      savingsWithdrawnPeriod: fromScaledCents(periodTotals.savingsWithdrawnCents, decimals),
      netSavingsAllocatedPeriod: fromScaledCents(periodTotals.netSavingsAllocatedCents, decimals),
      debtRepaidOutPeriod: fromScaledCents(periodTotals.debtRepaidOutCents, decimals),
      debtCollectedInPeriod: fromScaledCents(periodTotals.debtCollectedInCents, decimals),
      netCashSavings: fromScaledCents(periodTotals.netCashSavingsCents, decimals),
      remainingAvailableMoney: fromScaledCents(periodTotals.remainingAvailableCents, decimals),
      savingsRatePct,
    },
    currentMonthSummary: {
      startDate: currentMonthBounds.startYmd,
      endDate: currentMonthBounds.endYmd,
      grossIncome: fromScaledCents(currentMonthTotals.grossIncomeCents, decimals),
      workExpenses: fromScaledCents(currentMonthTotals.workExpensesCents, decimals),
      netIncome: fromScaledCents(currentMonthTotals.netIncomeCents, decimals),
      personalExpenses: fromScaledCents(currentMonthTotals.personalExpensesCents, decimals),
      totalExpenses: fromScaledCents(currentMonthTotals.totalExpensesCents, decimals),
      netSavingsAllocated: fromScaledCents(currentMonthTotals.netSavingsAllocatedCents, decimals),
      remainingAvailableMoney: fromScaledCents(currentMonthTotals.remainingAvailableCents, decimals),
    },
    budgets: budgetReports,
    budgetTotals: {
      totalPlanned: fromScaledCents(totalBudgetPlannedCents, decimals),
      totalActual: fromScaledCents(totalBudgetActualCents, decimals),
      totalRemaining: fromScaledCents(totalBudgetPlannedCents - totalBudgetActualCents, decimals),
      percentUsed:
        totalBudgetPlannedCents > 0
          ? Math.round(((totalBudgetActualCents / totalBudgetPlannedCents) * 100) * 10) / 10
          : 0,
    },
    savingsGoals: enrichedGoals,
    emergencyFund: {
      goalId: emergencyGoal?.id || null,
      currentAmount: fromScaledCents(emergencyCurrentCents, decimals),
      estimatedEssentialMonthly: fromScaledCents(userEstimateCents, decimals),
      estimatedFromHistoryMonthly: fromScaledCents(estimatedHistoryEssentialCents, decimals),
      targetMonths,
      recommendedTarget: fromScaledCents(recommendedEmergencyCents, decimals),
      configuredTarget: fromScaledCents(configuredEmergencyCents, decimals),
      monthsCovered,
      percentComplete: emergencyPct,
    },
    debtsSummary: {
      totalIOweRemaining: fromScaledCents(totalIOweCents, decimals),
      totalOwedToMeRemaining: fromScaledCents(totalOwedToMeCents, decimals),
      activeIOweCount,
      activeOwedToMeCount,
      overdueCount: overdueDebtCount,
    },
    upcomingBills,
    recentTransactions,
    expenseBreakdown: buildBreakdown('expense'),
    incomeBreakdown: buildBreakdown('income'),
    monthlySeries,
    smartVariableIncomePlan: {
      basisNetIncome: fromScaledCents(basisNetIncomeCents, decimals),
      essentialsBudgetTarget: fromScaledCents(essentialsFloorCents, decimals),
      recommendedSavingsAllocation: fromScaledCents(recommendedSavingsCents, decimals),
      recommendedDebtAllocation: fromScaledCents(recommendedDebtCents, decimals),
      flexiblePersonalAllowance: fromScaledCents(flexibleCents, decimals),
      incomeVariabilityNote: variabilityNote,
    },
  };
}

function escapeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  // Neutralize CSV formula injection in spreadsheet tools
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\r\n');
}
