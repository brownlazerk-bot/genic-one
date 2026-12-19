import { GoogleGenAI } from '@google/genai';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getServerConfig } from '../config/env.ts';
import {
  advanceRecurringYmd,
  computeFinanceDashboardReport,
  formatMoneyText,
  getTodayYmdInTimezone,
  type FinanceDashboardReport,
  type PeriodPreset,
  type StoredDebtRepayment,
  type StoredFinanceBudget,
  type StoredFinancePreferences,
  type StoredFinanceTransaction,
  type StoredFinancialDebt,
  type StoredRecurringFinancialItem,
  type StoredSavingsContribution,
  type StoredSavingsGoal,
  type SupportedCurrency,
} from './financeEngine.ts';
import { getSafeTimezone } from './productivityService.ts';

export function isMissingFinanceTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    error.code === '42883' ||
    Boolean(error.message && error.message.includes('Could not find the table'))
  );
}

export interface StoredFinanceCategory {
  id: string;
  user_id: string;
  kind: 'income' | 'expense';
  name: string;
  is_work_default: boolean;
  is_essential: boolean;
  created_at: string;
  updated_at: string;
}

export interface LoadedFinanceBundle {
  preferences: StoredFinancePreferences;
  categories: StoredFinanceCategory[];
  transactions: StoredFinanceTransaction[];
  budgets: StoredFinanceBudget[];
  goals: StoredSavingsGoal[];
  contributions: StoredSavingsContribution[];
  recurringItems: StoredRecurringFinancialItem[];
  debts: StoredFinancialDebt[];
  debtRepayments: StoredDebtRepayment[];
}

export function buildDefaultFinancePreferences(userId: string): StoredFinancePreferences {
  return {
    user_id: userId,
    default_currency: 'RWF',
    budget_rollover_mode: 'reset',
    essential_monthly_estimate: null,
    emergency_target_months: 3,
    emergency_target_amount: null,
    finance_reminders_enabled: true,
  };
}

export async function ensureFinancePreferences(
  client: SupabaseClient,
  userId: string
): Promise<StoredFinancePreferences> {
  const { data, error } = await client
    .from('finance_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    if (isMissingFinanceTableError(error)) {
      throw Object.assign(new Error('MIGRATION_REQUIRED'), { code: 'MIGRATION_REQUIRED' });
    }
    return buildDefaultFinancePreferences(userId);
  }

  if (data) {
    return data as StoredFinancePreferences;
  }

  const defaults = buildDefaultFinancePreferences(userId);
  const { data: inserted } = await client
    .from('finance_preferences')
    .insert(defaults)
    .select('*')
    .maybeSingle();

  return (inserted as StoredFinancePreferences) || defaults;
}

export async function loadUserFinanceBundle(
  client: SupabaseClient,
  userId: string
): Promise<LoadedFinanceBundle> {
  const [
    prefRes,
    catRes,
    txRes,
    budgetRes,
    goalRes,
    contribRes,
    recRes,
    debtRes,
    repRes,
  ] = await Promise.all([
    client.from('finance_preferences').select('*').eq('user_id', userId).maybeSingle(),
    client.from('finance_categories').select('*').eq('user_id', userId).order('name'),
    client
      .from('finance_transactions')
      .select('*')
      .eq('user_id', userId)
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(2000),
    client.from('finance_budgets').select('*').eq('user_id', userId).order('category'),
    client.from('savings_goals').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    client
      .from('savings_contributions')
      .select('*')
      .eq('user_id', userId)
      .order('contributed_date', { ascending: false })
      .limit(2000),
    client
      .from('recurring_financial_items')
      .select('*')
      .eq('user_id', userId)
      .order('next_due_date', { ascending: true }),
    client
      .from('financial_debts')
      .select('*')
      .eq('user_id', userId)
      .order('due_date', { ascending: true, nullsFirst: false }),
    client
      .from('debt_repayments')
      .select('*')
      .eq('user_id', userId)
      .order('repayment_date', { ascending: false })
      .limit(1000),
  ]);

  const namedResults = [
    { table: 'finance_preferences', res: prefRes, critical: false },
    { table: 'finance_categories', res: catRes, critical: false },
    { table: 'finance_transactions', res: txRes, critical: true },
    { table: 'finance_budgets', res: budgetRes, critical: true },
    { table: 'savings_goals', res: goalRes, critical: true },
    { table: 'savings_contributions', res: contribRes, critical: false },
    { table: 'recurring_financial_items', res: recRes, critical: false },
    { table: 'financial_debts', res: debtRes, critical: false },
    { table: 'debt_repayments', res: repRes, critical: false },
  ];

  for (const item of namedResults) {
    const err = item.res.error;
    if (!err) continue;
    if (isMissingFinanceTableError(err)) {
      throw Object.assign(new Error('MIGRATION_REQUIRED'), { code: 'MIGRATION_REQUIRED' });
    }
    console.error(`[financeService] Query failed on ${item.table}:`, {
      code: err.code,
      message: err.message,
    });
    if (item.critical) {
      throw Object.assign(
        new Error(`Unable to query ${item.table}: ${err.message}`),
        { code: 'FINANCE_QUERY_FAILED' }
      );
    }
  }

  return {
    preferences:
      (prefRes.data as StoredFinancePreferences | null) || buildDefaultFinancePreferences(userId),
    categories: (catRes.data || []) as StoredFinanceCategory[],
    transactions: (txRes.data || []) as StoredFinanceTransaction[],
    budgets: (budgetRes.data || []) as StoredFinanceBudget[],
    goals: (goalRes.data || []) as StoredSavingsGoal[],
    contributions: (contribRes.data || []) as StoredSavingsContribution[],
    recurringItems: (recRes.data || []) as StoredRecurringFinancialItem[],
    debts: (debtRes.data || []) as StoredFinancialDebt[],
    debtRepayments: (repRes.data || []) as StoredDebtRepayment[],
  };
}

export async function processDueRecurringFinancialItemsForUser(
  client: SupabaseClient,
  userId: string,
  timezone: string,
  options?: { useAdminDirectWrites?: boolean }
): Promise<{ processedOccurrences: number }> {
  const todayYmd = getTodayYmdInTimezone(timezone);
  const { data: items, error } = await client
    .from('recurring_financial_items')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'active')
    .lte('next_due_date', todayYmd)
    .order('next_due_date', { ascending: true })
    .limit(50);

  if (error || !items || items.length === 0) {
    return { processedOccurrences: 0 };
  }

  let processedOccurrences = 0;

  for (const item of items as StoredRecurringFinancialItem[]) {
    let cursorDue = item.next_due_date;
    let lastProcessed = item.last_processed_date;
    let safety = 0;

    while (cursorDue <= todayYmd && safety < 18) {
      safety += 1;
      const dedupeKey = `rec:${item.id}:${cursorDue}`;

      if (item.auto_create_transaction) {
        if (item.kind === 'savings_contribution' && item.goal_id) {
          if (!options?.useAdminDirectWrites) {
            await client.rpc('record_savings_movement', {
              p_goal_id: item.goal_id,
              p_entry_type: 'contribution',
              p_amount: Number(item.amount),
              p_contributed_date: cursorDue,
              p_note: item.title,
              p_recurring_item_id: item.id,
              p_dedupe_key: dedupeKey,
            });
          } else {
            // Admin cron safe idempotent path
            const { data: existingContrib } = await client
              .from('savings_contributions')
              .select('id')
              .eq('user_id', userId)
              .eq('dedupe_key', dedupeKey)
              .maybeSingle();

            if (!existingContrib) {
              const { data: goalRow } = await client
                .from('savings_goals')
                .select('*')
                .eq('id', item.goal_id)
                .eq('user_id', userId)
                .maybeSingle();
              if (goalRow) {
                const { error: insErr } = await client.from('savings_contributions').insert({
                  user_id: userId,
                  goal_id: item.goal_id,
                  entry_type: 'contribution',
                  amount: Number(item.amount),
                  currency: goalRow.currency,
                  note: item.title,
                  contributed_date: cursorDue,
                  recurring_item_id: item.id,
                  dedupe_key: dedupeKey,
                });
                if (!insErr) {
                  const newAmt = Number(goalRow.current_amount) + Number(item.amount);
                  const newStatus =
                    newAmt >= Number(goalRow.target_amount) ? 'completed' : goalRow.status;
                  await client
                    .from('savings_goals')
                    .update({ current_amount: newAmt, status: newStatus })
                    .eq('id', goalRow.id)
                    .eq('user_id', userId);
                }
              }
            }
          }
          processedOccurrences += 1;
        } else if (item.kind !== 'savings_contribution') {
          const txKind = item.kind === 'income' ? 'income' : 'expense';
          const { error: txErr } = await client
            .from('finance_transactions')
            .upsert(
              {
                user_id: userId,
                kind: txKind,
                title: item.title,
                amount: Number(item.amount),
                currency: item.currency,
                category: item.category || (txKind === 'income' ? 'Other' : 'Other'),
                source_or_payee: item.source_or_payee || '',
                payment_method: item.payment_method || 'mobile_money',
                is_work_expense: txKind === 'expense' ? item.is_work_expense : false,
                is_essential: txKind === 'expense' ? item.is_essential : false,
                status: 'completed',
                transaction_date: cursorDue,
                notes: item.notes || '',
                recurring_item_id: item.id,
                dedupe_key: dedupeKey,
              },
              { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true }
            );
          if (!txErr) {
            processedOccurrences += 1;
          }
        }
      }

      lastProcessed = cursorDue;
      const nextDate = advanceRecurringYmd(cursorDue, item.frequency, item.interval_count);
      if (nextDate <= cursorDue) break;
      cursorDue = nextDate;
    }

    if (cursorDue !== item.next_due_date || lastProcessed !== item.last_processed_date) {
      await client
        .from('recurring_financial_items')
        .update({
          next_due_date: cursorDue,
          last_processed_date: lastProcessed,
        })
        .eq('id', item.id)
        .eq('user_id', userId);
    }
  }

  return { processedOccurrences };
}

export async function syncFinanceNotificationsForUser(
  client: SupabaseClient,
  userId: string,
  timezone: string,
  precomputedReport?: FinanceDashboardReport
): Promise<{ deliveredCount: number }> {
  let deliveredCount = 0;

  try {
    const [profileRes, prefRes] = await Promise.all([
      client
        .from('user_profiles')
        .select('notification_preferences')
        .eq('id', userId)
        .maybeSingle(),
      client
        .from('finance_preferences')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle(),
    ]);

    if (prefRes.error && isMissingFinanceTableError(prefRes.error)) {
      return { deliveredCount: 0 };
    }

    const notifPrefs = (profileRes.data?.notification_preferences || {}) as Record<string, unknown>;
    const financePref =
      (prefRes.data as StoredFinancePreferences | null) || buildDefaultFinancePreferences(userId);

    if (notifPrefs.finance_alerts === false || !financePref.finance_reminders_enabled) {
      return { deliveredCount: 0 };
    }

    let report = precomputedReport;
    if (!report) {
      const bundle = await loadUserFinanceBundle(client, userId);
      report = computeFinanceDashboardReport({
        currency: bundle.preferences.default_currency || 'RWF',
        timezone,
        periodPreset: 'month',
        preferences: bundle.preferences,
        transactions: bundle.transactions,
        budgets: bundle.budgets,
        goals: bundle.goals,
        contributions: bundle.contributions,
        recurringItems: bundle.recurringItems,
        debts: bundle.debts,
        debtRepayments: bundle.debtRepayments,
      });
    }

    const nowIso = new Date().toISOString();
    const todayYmd = report.todayYmd;
    const notificationsToUpsert: Array<Record<string, unknown>> = [];

    // 1. Recurring bills / items approaching or due today
    for (const bill of report.upcomingBills) {
      if (bill.kind === 'income') continue;
      if (bill.days_until_due <= bill.reminder_days_before && bill.days_until_due >= -3) {
        const dedupeKey = `finbill:${bill.id}:${bill.next_due_date}`;
        const dueLabel =
          bill.days_until_due === 0
            ? 'due today'
            : bill.days_until_due < 0
              ? `overdue by ${Math.abs(bill.days_until_due)} day(s)`
              : `due in ${bill.days_until_due} day(s)`;
        notificationsToUpsert.push({
          user_id: userId,
          kind: 'finance_bill',
          title: `Upcoming ${bill.kind}: ${bill.title}`,
          body: `${formatMoneyText(bill.amount_num, bill.currency)} is ${dueLabel} (${bill.next_due_date}).`,
          is_read: false,
          source_type: 'finance_recurring',
          source_id: bill.id,
          dedupe_key: dedupeKey,
          delivered_at: nowIso,
        });
      }
    }

    // 2. Budgets approaching or exceeding limit
    for (const bud of report.budgets) {
      if (!bud.is_active || bud.status === 'on_track') continue;
      const dedupeKey = `finbud:${bud.id}:${bud.period_start}:${bud.status}`;
      const statusText =
        bud.status === 'exceeded'
          ? `exceeded (${bud.percent_used}% used)`
          : `at ${bud.percent_used}% of limit`;
      notificationsToUpsert.push({
        user_id: userId,
        kind: 'budget_alert',
        title: `Budget alert: ${bud.category}`,
        body: `Your ${bud.period_type} ${bud.category} budget is ${statusText} (${formatMoneyText(bud.actual_spent, bud.currency)} / ${formatMoneyText(bud.effective_limit, bud.currency)}).`,
        is_read: false,
        source_type: 'finance_budget',
        source_id: bud.id,
        dedupe_key: dedupeKey,
        delivered_at: nowIso,
      });
    }

    // 3. Debts due soon or overdue
    const { data: activeDebts } = await client
      .from('financial_debts')
      .select('*')
      .eq('user_id', userId)
      .neq('status', 'paid_off')
      .not('due_date', 'is', null)
      .limit(40);

    const todayMs = Date.parse(`${todayYmd}T00:00:00Z`);
    for (const debt of (activeDebts || []) as StoredFinancialDebt[]) {
      if (!debt.due_date) continue;
      const dueMs = Date.parse(`${debt.due_date}T00:00:00Z`);
      const daysUntil = Math.round((dueMs - todayMs) / 86400_000);
      if (daysUntil <= 3 && daysUntil >= -7) {
        const dedupeKey = `findebt:${debt.id}:${debt.due_date}`;
        const label =
          debt.direction === 'i_owe'
            ? `Payment owed to ${debt.counterparty_name}`
            : `Expected repayment from ${debt.counterparty_name}`;
        notificationsToUpsert.push({
          user_id: userId,
          kind: 'debt_reminder',
          title: `${label}: ${debt.title}`,
          body: `${formatMoneyText(Number(debt.remaining_amount), debt.currency)} remaining · due ${debt.due_date}.`,
          is_read: false,
          source_type: 'finance_debt',
          source_id: debt.id,
          dedupe_key: dedupeKey,
          delivered_at: nowIso,
        });
      }
    }

    for (const payload of notificationsToUpsert) {
      const { error } = await client
        .from('user_notifications')
        .upsert(payload, { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true });
      if (!error) {
        deliveredCount += 1;
      }
    }
  } catch {
    // Non-blocking if finance tables are not yet migrated
  }

  return { deliveredCount };
}

export async function syncAllFinanceAutomationCron(adminClient: SupabaseClient): Promise<{
  usersProcessed: number;
  recurringOccurrences: number;
  financeNotifications: number;
}> {
  let usersProcessed = 0;
  let recurringOccurrences = 0;
  let financeNotifications = 0;

  try {
    const { data: activeRecUsers, error } = await adminClient
      .from('recurring_financial_items')
      .select('user_id')
      .eq('status', 'active')
      .limit(200);

    if (error && isMissingFinanceTableError(error)) {
      return { usersProcessed: 0, recurringOccurrences: 0, financeNotifications: 0 };
    }

    const { data: budgetUsers } = await adminClient
      .from('finance_budgets')
      .select('user_id')
      .eq('is_active', true)
      .limit(200);

    const userIds = Array.from(
      new Set([
        ...(activeRecUsers || []).map((r) => r.user_id as string),
        ...(budgetUsers || []).map((b) => b.user_id as string),
      ])
    );

    if (userIds.length === 0) {
      return { usersProcessed: 0, recurringOccurrences: 0, financeNotifications: 0 };
    }

    const { data: profiles } = await adminClient
      .from('user_profiles')
      .select('id, timezone')
      .in('id', userIds);

    const tzMap = new Map<string, string>();
    for (const p of profiles || []) {
      tzMap.set(p.id as string, getSafeTimezone(p.timezone as string | null));
    }

    for (const uid of userIds) {
      usersProcessed += 1;
      const tz = tzMap.get(uid) || 'Africa/Kigali';
      const recRes = await processDueRecurringFinancialItemsForUser(adminClient, uid, tz, {
        useAdminDirectWrites: true,
      });
      recurringOccurrences += recRes.processedOccurrences;

      const notifRes = await syncFinanceNotificationsForUser(adminClient, uid, tz);
      financeNotifications += notifRes.deliveredCount;
    }
  } catch {
    // Non-blocking
  }

  return { usersProcessed, recurringOccurrences, financeNotifications };
}

export async function generateFinanceInsightsWithGemini(params: {
  report: FinanceDashboardReport;
  language: 'en' | 'rw' | 'fr' | 'sw';
  displayName: string;
  question?: string;
}): Promise<{
  summary: string;
  highlights: string[];
  actionableSteps: string[];
  model: string;
}> {
  const { geminiApiKey, geminiModel } = getServerConfig();
  if (!geminiApiKey || geminiApiKey === 'MY_GEMINI_API_KEY') {
    throw Object.assign(
      new Error('Gemini AI is not configured yet. Please set GEMINI_API_KEY in the server Secrets panel.'),
      { status: 503, code: 'GEMINI_NOT_CONFIGURED' }
    );
  }

  const languageNames: Record<string, string> = {
    en: 'English',
    rw: 'Kinyarwanda',
    fr: 'French',
    sw: 'Swahili',
  };

  const ai = new GoogleGenAI({
    apiKey: geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const activeModel =
    geminiModel && /^gemini-3/i.test(geminiModel.trim())
      ? geminiModel.trim()
      : 'gemini-3.5-flash-lite';

  const compactMetrics = {
    currency: params.report.currency,
    period: params.report.period,
    allTimeAvailableBalance: params.report.summary.allTimeAvailableBalance,
    allTimeTotalSavingsGoals: params.report.summary.allTimeTotalSavingsGoals,
    grossIncome: params.report.summary.grossIncome,
    expectedIncome: params.report.summary.expectedIncome,
    workExpenses: params.report.summary.workExpenses,
    netIncome: params.report.summary.netIncome,
    personalExpenses: params.report.summary.personalExpenses,
    remainingAvailableMoney: params.report.summary.remainingAvailableMoney,
    savingsRatePct: params.report.summary.savingsRatePct,
    topExpenseCategories: params.report.expenseBreakdown.slice(0, 6),
    budgets: params.report.budgets.slice(0, 8).map((b) => ({
      category: b.category,
      period_type: b.period_type,
      limit: b.effective_limit,
      spent: b.actual_spent,
      remaining: b.remaining,
      percent_used: b.percent_used,
      status: b.status,
    })),
    emergencyFund: params.report.emergencyFund,
    debtsSummary: params.report.debtsSummary,
    upcomingBillsCount: params.report.upcomingBills.length,
    upcomingBillsNext3: params.report.upcomingBills.slice(0, 3).map((b) => ({
      title: b.title,
      amount: b.amount_num,
      next_due_date: b.next_due_date,
    })),
    smartVariableIncomePlan: params.report.smartVariableIncomePlan,
  };

  const userPrompt = params.question?.trim()
    ? `User question: ${params.question.trim()}\n\nDeterministic database metrics:\n${JSON.stringify(compactMetrics)}`
    : `Analyze these deterministic financial metrics for ${params.displayName} and provide grounded financial insights:\n${JSON.stringify(compactMetrics)}`;

  const interaction = await ai.interactions.create({
    model: activeModel,
    input: userPrompt,
    system_instruction: `You are GENIC's personal finance analyst. Respond in ${languageNames[params.language] || 'English'}. Base every single number strictly on the deterministic JSON metrics provided—never invent numbers, transactions, or balances. Distinguish clearly between factual historical figures and future estimates/recommendations. Keep insights calm, practical, and tailored to irregular or salaried cashflow.`,
    generation_config: {
      thinking_level: 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          highlights: {
            type: 'array',
            items: { type: 'string' },
          },
          actionableSteps: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['summary', 'highlights', 'actionableSteps'],
      },
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim() || '';
  const parsed = JSON.parse(rawText) as {
    summary?: string;
    highlights?: string[];
    actionableSteps?: string[];
  };

  return {
    summary: parsed.summary || '',
    highlights: Array.isArray(parsed.highlights) ? parsed.highlights.slice(0, 5) : [],
    actionableSteps: Array.isArray(parsed.actionableSteps)
      ? parsed.actionableSteps.slice(0, 5)
      : [],
    model: activeModel,
  };
}
