import type {
  CsvReportType,
  DebtRepayment,
  FinanceBudgetStatus,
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
  SavingsGoal,
  SupportedCurrency,
} from '../types/finance';

export class FinanceApiError extends Error {
  code?: string;
  status: number;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'FinanceApiError';
    this.status = status;
    this.code = code;
  }
}

async function parseJsonOrThrow<T>(response: Response, fallback: string): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!response.ok) {
    throw new FinanceApiError(body.error || fallback, response.status, body.code);
  }
  return body;
}

// 1. Preferences & Categories
export async function fetchFinancePreferences(accessToken: string): Promise<{
  preferences: FinancePreferences;
  defaultCategories: { income: string[]; expense: string[] };
  customCategories: FinanceCategory[];
}> {
  const response = await fetch('/api/finance/preferences', {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  return parseJsonOrThrow(response, 'Unable to load finance preferences.');
}

export async function updateFinancePreferences(
  accessToken: string,
  payload: Partial<{
    default_currency: SupportedCurrency;
    budget_rollover_mode: 'reset' | 'carry_forward';
    essential_monthly_estimate: number | null;
    emergency_target_months: number;
    emergency_target_amount: number | null;
    finance_reminders_enabled: boolean;
  }>
): Promise<FinancePreferences> {
  const response = await fetch('/api/finance/preferences', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ preferences: FinancePreferences }>(
    response,
    'Unable to update finance preferences.'
  );
  return data.preferences;
}

export async function createFinanceCategory(
  accessToken: string,
  payload: {
    kind: 'income' | 'expense';
    name: string;
    is_work_default?: boolean;
    is_essential?: boolean;
  }
): Promise<FinanceCategory> {
  const response = await fetch('/api/finance/categories', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ category: FinanceCategory }>(
    response,
    'Unable to create category.'
  );
  return data.category;
}

// 2. Dashboard Report & Gemini AI Insights
export async function fetchFinanceDashboard(
  accessToken: string,
  params?: {
    period?: PeriodPreset;
    startDate?: string;
    endDate?: string;
    currency?: SupportedCurrency | string;
  }
): Promise<{
  report: FinanceDashboardReport;
  preferences: FinancePreferences;
  customCategories: FinanceCategory[];
}> {
  const qs = new URLSearchParams();
  if (params?.period) qs.set('period', params.period);
  if (params?.startDate) qs.set('startDate', params.startDate);
  if (params?.endDate) qs.set('endDate', params.endDate);
  if (params?.currency) qs.set('currency', params.currency);

  const queryStr = qs.toString();
  const response = await fetch(`/api/finance/dashboard${queryStr ? `?${queryStr}` : ''}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  return parseJsonOrThrow(response, 'Unable to load finance dashboard.');
}

export async function fetchFinanceInsights(
  accessToken: string,
  payload: {
    period?: PeriodPreset;
    startDate?: string;
    endDate?: string;
    currency?: SupportedCurrency | string;
    question?: string;
  }
): Promise<{ insights: FinanceInsightsResult }> {
  const response = await fetch('/api/finance/insights', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow(response, 'Unable to generate financial insights.');
}

// 3. CSV Reports Export (authenticated blob download)
export async function downloadFinanceCsvReport(
  accessToken: string,
  params: {
    type: CsvReportType;
    period?: PeriodPreset;
    startDate?: string;
    endDate?: string;
    currency?: string;
  }
): Promise<void> {
  const qs = new URLSearchParams();
  qs.set('type', params.type);
  if (params.period) qs.set('period', params.period);
  if (params.startDate) qs.set('startDate', params.startDate);
  if (params.endDate) qs.set('endDate', params.endDate);
  if (params.currency) qs.set('currency', params.currency);

  const response = await fetch(`/api/finance/reports/export?${qs.toString()}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  if (!response.ok) {
    const errBody = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
    throw new FinanceApiError(
      errBody.error || 'Unable to export CSV report.',
      response.status,
      errBody.code
    );
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = /filename="([^"]+)"/.exec(disposition);
  const filename = match?.[1] || `genic-${params.type}.csv`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// 4. Transactions
export async function fetchTransactions(
  accessToken: string,
  params?: {
    kind?: 'all' | 'income' | 'expense';
    status?: 'all' | 'completed' | 'expected';
    category?: string;
    workOnly?: boolean;
    personalOnly?: boolean;
    search?: string;
    startDate?: string;
    endDate?: string;
    currency?: string;
  }
): Promise<FinanceTransaction[]> {
  const qs = new URLSearchParams();
  if (params?.kind && params.kind !== 'all') qs.set('kind', params.kind);
  if (params?.status && params.status !== 'all') qs.set('status', params.status);
  if (params?.category) qs.set('category', params.category);
  if (params?.workOnly) qs.set('workOnly', 'true');
  if (params?.personalOnly) qs.set('personalOnly', 'true');
  if (params?.search?.trim()) qs.set('search', params.search.trim());
  if (params?.startDate) qs.set('startDate', params.startDate);
  if (params?.endDate) qs.set('endDate', params.endDate);
  if (params?.currency) qs.set('currency', params.currency);

  const queryStr = qs.toString();
  const response = await fetch(`/api/finance/transactions${queryStr ? `?${queryStr}` : ''}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  const data = await parseJsonOrThrow<{ transactions: FinanceTransaction[] }>(
    response,
    'Unable to load transactions.'
  );
  return data.transactions;
}

export interface TransactionPayload {
  kind: 'income' | 'expense';
  title: string;
  amount: number;
  currency?: SupportedCurrency;
  category: string;
  source_or_payee?: string;
  payment_method?: PaymentMethod;
  is_work_expense?: boolean;
  is_essential?: boolean;
  status?: 'completed' | 'expected';
  transaction_date: string;
  notes?: string;
}

export async function createTransaction(
  accessToken: string,
  payload: TransactionPayload
): Promise<FinanceTransaction> {
  const response = await fetch('/api/finance/transactions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ transaction: FinanceTransaction }>(
    response,
    'Unable to create transaction.'
  );
  return data.transaction;
}

export async function updateTransaction(
  accessToken: string,
  txId: string,
  payload: Partial<TransactionPayload>
): Promise<FinanceTransaction> {
  const response = await fetch(`/api/finance/transactions/${encodeURIComponent(txId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ transaction: FinanceTransaction }>(
    response,
    'Unable to update transaction.'
  );
  return data.transaction;
}

export async function markIncomeReceived(
  accessToken: string,
  txId: string,
  receivedDate?: string
): Promise<FinanceTransaction> {
  const response = await fetch(`/api/finance/transactions/${encodeURIComponent(txId)}/receive`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(receivedDate ? { received_date: receivedDate } : {}),
  });
  const data = await parseJsonOrThrow<{ transaction: FinanceTransaction }>(
    response,
    'Unable to mark income as received.'
  );
  return data.transaction;
}

export async function deleteTransaction(accessToken: string, txId: string): Promise<string> {
  const response = await fetch(`/api/finance/transactions/${encodeURIComponent(txId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  const data = await parseJsonOrThrow<{ deletedId: string }>(
    response,
    'Unable to delete transaction.'
  );
  return data.deletedId;
}

// 5. Budgets
export async function fetchBudgets(
  accessToken: string,
  currency?: string
): Promise<{
  budgets: FinanceBudgetStatus[];
  budgetTotals: FinanceDashboardReport['budgetTotals'];
  smartVariableIncomePlan: FinanceDashboardReport['smartVariableIncomePlan'];
}> {
  const qs = currency ? `?currency=${encodeURIComponent(currency)}` : '';
  const response = await fetch(`/api/finance/budgets${qs}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  return parseJsonOrThrow(response, 'Unable to load budgets.');
}

export async function saveBudget(
  accessToken: string,
  payload: {
    category: string;
    period_type: 'monthly' | 'weekly';
    amount: number;
    currency?: SupportedCurrency;
    carry_forward?: boolean;
    alert_threshold_pct?: number;
    is_active?: boolean;
    notes?: string;
  }
): Promise<void> {
  const response = await fetch('/api/finance/budgets', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  await parseJsonOrThrow(response, 'Unable to save budget.');
}

export async function updateBudget(
  accessToken: string,
  budgetId: string,
  payload: Partial<{
    category: string;
    period_type: 'monthly' | 'weekly';
    amount: number;
    carry_forward: boolean;
    alert_threshold_pct: number;
    is_active: boolean;
    notes: string;
  }>
): Promise<void> {
  const response = await fetch(`/api/finance/budgets/${encodeURIComponent(budgetId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  await parseJsonOrThrow(response, 'Unable to update budget.');
}

export async function deleteBudget(accessToken: string, budgetId: string): Promise<void> {
  const response = await fetch(`/api/finance/budgets/${encodeURIComponent(budgetId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  await parseJsonOrThrow(response, 'Unable to delete budget.');
}

// 6. Savings Goals & Emergency Fund
export async function fetchSavingsGoalsData(
  accessToken: string,
  currency?: string
): Promise<{
  goals: FinanceDashboardReport['savingsGoals'];
  contributions: SavingsContribution[];
  emergencyFund: FinanceDashboardReport['emergencyFund'];
}> {
  const qs = currency ? `?currency=${encodeURIComponent(currency)}` : '';
  const response = await fetch(`/api/finance/goals${qs}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  return parseJsonOrThrow(response, 'Unable to load savings goals.');
}

export async function createSavingsGoal(
  accessToken: string,
  payload: {
    name: string;
    goal_type?: 'standard' | 'emergency_fund';
    target_amount: number;
    current_amount?: number;
    currency?: SupportedCurrency;
    target_date?: string | null;
    priority?: 'low' | 'medium' | 'high';
    description?: string;
  }
): Promise<SavingsGoal> {
  const response = await fetch('/api/finance/goals', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ goal: SavingsGoal }>(
    response,
    'Unable to create savings goal.'
  );
  return data.goal;
}

export async function updateSavingsGoal(
  accessToken: string,
  goalId: string,
  payload: Partial<{
    name: string;
    target_amount: number;
    target_date: string | null;
    priority: 'low' | 'medium' | 'high';
    description: string;
    status: 'active' | 'paused' | 'completed';
  }>
): Promise<SavingsGoal> {
  const response = await fetch(`/api/finance/goals/${encodeURIComponent(goalId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ goal: SavingsGoal }>(
    response,
    'Unable to update savings goal.'
  );
  return data.goal;
}

export async function contributeToSavingsGoal(
  accessToken: string,
  goalId: string,
  payload: { amount: number; contributed_date?: string; note?: string }
): Promise<void> {
  const response = await fetch(`/api/finance/goals/${encodeURIComponent(goalId)}/contribute`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  await parseJsonOrThrow(response, 'Unable to record savings contribution.');
}

export async function withdrawFromSavingsGoal(
  accessToken: string,
  goalId: string,
  payload: { amount: number; contributed_date?: string; note?: string; confirmed: true }
): Promise<void> {
  const response = await fetch(`/api/finance/goals/${encodeURIComponent(goalId)}/withdraw`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  await parseJsonOrThrow(response, 'Unable to record savings withdrawal.');
}

export async function deleteSavingsGoal(accessToken: string, goalId: string): Promise<void> {
  const response = await fetch(`/api/finance/goals/${encodeURIComponent(goalId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  await parseJsonOrThrow(response, 'Unable to delete savings goal.');
}

export async function updateEmergencyFundSettings(
  accessToken: string,
  payload: {
    target_amount?: number;
    emergency_target_months?: number;
    essential_monthly_estimate?: number | null;
    currency?: SupportedCurrency;
  }
): Promise<void> {
  const response = await fetch('/api/finance/emergency-fund', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  await parseJsonOrThrow(response, 'Unable to update emergency fund settings.');
}

// 7. Recurring Financial Items
export async function fetchRecurringItems(
  accessToken: string
): Promise<RecurringFinancialItem[]> {
  const response = await fetch('/api/finance/recurring', {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  const data = await parseJsonOrThrow<{ recurringItems: RecurringFinancialItem[] }>(
    response,
    'Unable to load recurring financial items.'
  );
  return data.recurringItems;
}

export async function createRecurringItem(
  accessToken: string,
  payload: {
    kind: RecurringFinancialItem['kind'];
    title: string;
    amount: number;
    currency?: SupportedCurrency;
    category?: string;
    source_or_payee?: string;
    payment_method?: PaymentMethod;
    is_work_expense?: boolean;
    is_essential?: boolean;
    goal_id?: string | null;
    frequency: RecurringFinancialItem['frequency'];
    interval_count?: number;
    next_due_date: string;
    reminder_days_before?: number;
    auto_create_transaction?: boolean;
    notes?: string;
  }
): Promise<RecurringFinancialItem> {
  const response = await fetch('/api/finance/recurring', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ recurringItem: RecurringFinancialItem }>(
    response,
    'Unable to save recurring item.'
  );
  return data.recurringItem;
}

export async function updateRecurringItem(
  accessToken: string,
  itemId: string,
  payload: Partial<{
    kind: RecurringFinancialItem['kind'];
    title: string;
    amount: number;
    category: string;
    source_or_payee: string;
    payment_method: PaymentMethod;
    is_work_expense: boolean;
    is_essential: boolean;
    goal_id: string | null;
    frequency: RecurringFinancialItem['frequency'];
    interval_count: number;
    next_due_date: string;
    reminder_days_before: number;
    auto_create_transaction: boolean;
    status: RecurringFinancialItem['status'];
    notes: string;
  }>
): Promise<RecurringFinancialItem> {
  const response = await fetch(`/api/finance/recurring/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ recurringItem: RecurringFinancialItem }>(
    response,
    'Unable to update recurring item.'
  );
  return data.recurringItem;
}

export async function deleteRecurringItem(accessToken: string, itemId: string): Promise<void> {
  const response = await fetch(`/api/finance/recurring/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  await parseJsonOrThrow(response, 'Unable to delete recurring item.');
}

export async function processDueRecurringItems(
  accessToken: string
): Promise<{ processedOccurrences: number; notificationsDelivered: number }> {
  const response = await fetch('/api/finance/recurring/process', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  return parseJsonOrThrow(response, 'Unable to process due recurring items.');
}

// 8. Debts & Repayments
export async function fetchDebtsData(
  accessToken: string
): Promise<{ debts: FinancialDebt[]; repayments: DebtRepayment[] }> {
  const response = await fetch('/api/finance/debts', {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  return parseJsonOrThrow(response, 'Unable to load debts.');
}

export async function createDebtRecord(
  accessToken: string,
  payload: {
    direction: 'i_owe' | 'owed_to_me';
    counterparty_name: string;
    title: string;
    original_amount: number;
    currency?: SupportedCurrency;
    due_date?: string | null;
    notes?: string;
  }
): Promise<FinancialDebt> {
  const response = await fetch('/api/finance/debts', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ debt: FinancialDebt }>(
    response,
    'Unable to save debt record.'
  );
  return data.debt;
}

export async function updateDebtRecord(
  accessToken: string,
  debtId: string,
  payload: Partial<{
    direction: 'i_owe' | 'owed_to_me';
    counterparty_name: string;
    title: string;
    due_date: string | null;
    notes: string;
  }>
): Promise<FinancialDebt> {
  const response = await fetch(`/api/finance/debts/${encodeURIComponent(debtId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ debt: FinancialDebt }>(
    response,
    'Unable to update debt record.'
  );
  return data.debt;
}

export async function recordDebtRepayment(
  accessToken: string,
  debtId: string,
  payload: {
    amount: number;
    repayment_date?: string;
    payment_method?: PaymentMethod;
    note?: string;
  }
): Promise<void> {
  const response = await fetch(`/api/finance/debts/${encodeURIComponent(debtId)}/repay`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload),
  });
  await parseJsonOrThrow(response, 'Unable to record repayment.');
}

export async function deleteDebtRecord(accessToken: string, debtId: string): Promise<void> {
  const response = await fetch(`/api/finance/debts/${encodeURIComponent(debtId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'same-origin',
  });
  await parseJsonOrThrow(response, 'Unable to delete debt record.');
}
