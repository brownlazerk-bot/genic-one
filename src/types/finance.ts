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

export type PaymentMethod = 'cash' | 'mobile_money' | 'bank' | 'card' | 'other';
export type PeriodPreset = 'today' | 'week' | 'month' | 'last_month' | 'year' | 'custom';

export interface FinancePreferences {
  id?: string;
  user_id: string;
  default_currency: SupportedCurrency;
  budget_rollover_mode: 'reset' | 'carry_forward';
  essential_monthly_estimate: number | null;
  emergency_target_months: number;
  emergency_target_amount: number | null;
  finance_reminders_enabled: boolean;
}

export interface FinanceCategory {
  id: string;
  user_id: string;
  kind: 'income' | 'expense';
  name: string;
  is_work_default: boolean;
  is_essential: boolean;
  created_at: string;
  updated_at: string;
}

export interface FinanceTransaction {
  id: string;
  user_id: string;
  kind: 'income' | 'expense';
  title: string;
  amount: number | string;
  currency: string;
  category: string;
  source_or_payee: string;
  payment_method: PaymentMethod;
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

export interface FinanceBudgetStatus {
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

export interface SavingsGoal {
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

export interface EnrichedSavingsGoal extends SavingsGoal {
  target_amount_num: number;
  current_amount_num: number;
  remaining_amount: number;
  percent_complete: number;
}

export interface SavingsContribution {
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

export interface RecurringFinancialItem {
  id: string;
  user_id: string;
  kind: 'income' | 'expense' | 'bill' | 'subscription' | 'savings_contribution';
  title: string;
  amount: number | string;
  currency: string;
  category: string;
  source_or_payee: string;
  payment_method: PaymentMethod;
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

export interface UpcomingBillItem extends RecurringFinancialItem {
  amount_num: number;
  days_until_due: number;
  is_due_soon: boolean;
  is_overdue: boolean;
}

export interface FinancialDebt {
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

export interface DebtRepayment {
  id: string;
  user_id: string;
  debt_id: string;
  amount: number | string;
  currency: string;
  repayment_date: string;
  payment_method: PaymentMethod;
  note: string;
  created_at: string;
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
  budgets: FinanceBudgetStatus[];
  budgetTotals: {
    totalPlanned: number;
    totalActual: number;
    totalRemaining: number;
    percentUsed: number;
  };
  savingsGoals: EnrichedSavingsGoal[];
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
  upcomingBills: UpcomingBillItem[];
  recentTransactions: FinanceTransaction[];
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

export interface FinanceInsightsResult {
  summary: string;
  highlights: string[];
  actionableSteps: string[];
  model: string;
}

export type CsvReportType =
  | 'transactions'
  | 'income'
  | 'expense'
  | 'budgets'
  | 'goals'
  | 'debts'
  | 'summary';
