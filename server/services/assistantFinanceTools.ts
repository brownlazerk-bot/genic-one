import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProductivityToolActionRecord } from './assistantProductivityTools.ts';
import {
  computeFinanceDashboardReport,
  formatMoneyText,
  getTodayYmdInTimezone,
  parseYmdStrict,
  type PeriodPreset,
  type SupportedCurrency,
} from './financeEngine.ts';
import {
  ensureFinancePreferences,
  isMissingFinanceTableError,
  loadUserFinanceBundle,
} from './financeService.ts';
import { getSafeTimezone, zonedDateTimeToUtcIso } from './productivityService.ts';
import { PERIOD_PRESETS, SUPPORTED_CURRENCIES } from '../validation/financeSchema.ts';

export const FINANCE_TOOL_DECLARATIONS = [
  {
    type: 'function' as const,
    name: 'get_finance_summary',
    description:
      'Fetch deterministic financial metrics for the authenticated user: available balance, gross income, work-related expenses, net income, personal expenses, remaining available money, net cash savings, budgets overview, emergency fund coverage, debts summary, upcoming recurring bills, and smart variable-income plan. Always call this before answering questions about balances, affordability, budgets, or savings status.',
    parameters: {
      type: 'object' as const,
      properties: {
        period: {
          type: 'string',
          enum: ['today', 'week', 'month', 'last_month', 'year', 'custom'],
          description: 'Time window preset (defaults to month).',
        },
        start_date: { type: 'string', description: 'Optional YYYY-MM-DD start date when period=custom.' },
        end_date: { type: 'string', description: 'Optional YYYY-MM-DD end date when period=custom.' },
        currency: {
          type: 'string',
          description: 'Optional ISO currency filter (e.g., RWF, USD, EUR). Defaults to user default currency.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'list_finance_transactions',
    description:
      'List the user’s income and/or expense transactions with optional kind, category, date range, or work-expense filter.',
    parameters: {
      type: 'object' as const,
      properties: {
        kind: { type: 'string', enum: ['all', 'income', 'expense'] },
        category: { type: 'string' },
        work_only: { type: 'boolean' },
        start_date: { type: 'string', description: 'YYYY-MM-DD' },
        end_date: { type: 'string', description: 'YYYY-MM-DD' },
        limit: { type: 'number' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'get_budgets',
    description:
      'Retrieve all user budgets with planned limits, carry-forward additions, actual spending, remaining balance, % consumed, and alert status.',
    parameters: {
      type: 'object' as const,
      properties: {
        currency: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'list_savings_goals',
    description:
      'List the user’s savings goals and emergency fund status, target dates, progress percentage, and remaining amounts.',
    parameters: {
      type: 'object' as const,
      properties: {
        currency: { type: 'string' },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'list_debts',
    description:
      'List debts the user owes (i_owe) and money owed to the user (owed_to_me), including remaining balances and due dates.',
    parameters: {
      type: 'object' as const,
      properties: {
        direction: { type: 'string', enum: ['all', 'i_owe', 'owed_to_me'] },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'list_recurring_bills',
    description:
      'List recurring income, bills, expenses, subscriptions, and scheduled savings transfers.',
    parameters: {
      type: 'object' as const,
      properties: {
        status: { type: 'string', enum: ['active', 'paused', 'cancelled', 'all'] },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'record_finance_transaction',
    description:
      'Log a personal bookkeeping record for an income or expense transaction in the user’s ledger. Does NOT execute real bank or Mobile Money payments. MUST set confirmed=true ONLY AFTER the user explicitly confirmed recording this transaction (or explicitly asked to log this exact amount and item).',
    parameters: {
      type: 'object' as const,
      properties: {
        kind: { type: 'string', enum: ['income', 'expense'] },
        title: { type: 'string' },
        amount: { type: 'number' },
        currency: { type: 'string' },
        category: { type: 'string' },
        source_or_payee: { type: 'string' },
        payment_method: {
          type: 'string',
          enum: ['cash', 'mobile_money', 'bank', 'card', 'other'],
        },
        is_work_expense: { type: 'boolean' },
        is_essential: { type: 'boolean' },
        status: { type: 'string', enum: ['completed', 'expected'] },
        transaction_date: { type: 'string', description: 'YYYY-MM-DD' },
        notes: { type: 'string' },
        confirmed: { type: 'boolean' },
      },
      required: ['kind', 'title', 'amount', 'category'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_or_update_budget',
    description:
      'Create or update a monthly or weekly category budget. Ask confirmation or set confirmed=true when user explicitly specifies category and amount.',
    parameters: {
      type: 'object' as const,
      properties: {
        category: { type: 'string' },
        period_type: { type: 'string', enum: ['monthly', 'weekly'] },
        amount: { type: 'number' },
        currency: { type: 'string' },
        carry_forward: { type: 'boolean' },
        confirmed: { type: 'boolean' },
      },
      required: ['category', 'amount'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_savings_goal',
    description:
      'Create a new savings goal or emergency fund goal. MUST set confirmed=true only after user specifies goal name and target amount.',
    parameters: {
      type: 'object' as const,
      properties: {
        name: { type: 'string' },
        goal_type: { type: 'string', enum: ['standard', 'emergency_fund'] },
        target_amount: { type: 'number' },
        currency: { type: 'string' },
        target_date: { type: 'string', description: 'Optional YYYY-MM-DD' },
        priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        description: { type: 'string' },
        confirmed: { type: 'boolean' },
      },
      required: ['name', 'target_amount'],
    },
  },
  {
    type: 'function' as const,
    name: 'record_savings_contribution',
    description:
      'Record a bookkeeping contribution or withdrawal on an existing savings goal. MUST set confirmed=true ONLY AFTER user explicitly confirms.',
    parameters: {
      type: 'object' as const,
      properties: {
        goal_id: { type: 'string' },
        entry_type: { type: 'string', enum: ['contribution', 'withdrawal'] },
        amount: { type: 'number' },
        note: { type: 'string' },
        confirmed: { type: 'boolean' },
      },
      required: ['goal_id', 'entry_type', 'amount'],
    },
  },
  {
    type: 'function' as const,
    name: 'record_debt_repayment',
    description:
      'Record a bookkeeping repayment toward a debt record. MUST set confirmed=true ONLY AFTER user explicitly confirms.',
    parameters: {
      type: 'object' as const,
      properties: {
        debt_id: { type: 'string' },
        amount: { type: 'number' },
        payment_method: {
          type: 'string',
          enum: ['cash', 'mobile_money', 'bank', 'card', 'other'],
        },
        note: { type: 'string' },
        confirmed: { type: 'boolean' },
      },
      required: ['debt_id', 'amount'],
    },
  },
  {
    type: 'function' as const,
    name: 'create_finance_reminder',
    description:
      'Create a bill payment or debt due reminder in user_reminders.',
    parameters: {
      type: 'object' as const,
      properties: {
        title: { type: 'string' },
        remind_date_local: { type: 'string', description: 'YYYY-MM-DD' },
        remind_time_local: { type: 'string', description: 'HH:MM 24-hour' },
        notes: { type: 'string' },
      },
      required: ['title', 'remind_date_local', 'remind_time_local'],
    },
  },
];

export const FINANCE_TOOL_NAMES = new Set(FINANCE_TOOL_DECLARATIONS.map((t) => t.name));

export async function executeFinanceToolCall(params: {
  name: string;
  args: Record<string, unknown>;
  userClient: SupabaseClient;
  userId: string;
  timezone: string;
}): Promise<{ output: Record<string, unknown>; action?: ProductivityToolActionRecord }> {
  const tz = getSafeTimezone(params.timezone);
  const { userClient, userId, args } = params;

  try {
    switch (params.name) {
      case 'get_finance_summary': {
        const bundle = await loadUserFinanceBundle(userClient, userId);
        const rawCurr =
          typeof args.currency === 'string' ? args.currency.trim().toUpperCase() : '';
        const currency: SupportedCurrency = (SUPPORTED_CURRENCIES as readonly string[]).includes(
          rawCurr
        )
          ? (rawCurr as SupportedCurrency)
          : bundle.preferences.default_currency || 'RWF';
        const rawPeriod = typeof args.period === 'string' ? args.period : 'month';
        const period: PeriodPreset = (PERIOD_PRESETS as readonly string[]).includes(rawPeriod)
          ? (rawPeriod as PeriodPreset)
          : 'month';

        const report = computeFinanceDashboardReport({
          currency,
          timezone: tz,
          periodPreset: period,
          startDate: typeof args.start_date === 'string' ? args.start_date : undefined,
          endDate: typeof args.end_date === 'string' ? args.end_date : undefined,
          preferences: bundle.preferences,
          transactions: bundle.transactions,
          budgets: bundle.budgets,
          goals: bundle.goals,
          contributions: bundle.contributions,
          recurringItems: bundle.recurringItems,
          debts: bundle.debts,
          debtRepayments: bundle.debtRepayments,
        });

        return {
          output: {
            currency: report.currency,
            availableCurrencies: report.availableCurrencies,
            period: report.period,
            summary: report.summary,
            currentMonthSummary: report.currentMonthSummary,
            budgetTotals: report.budgetTotals,
            topExpenseCategories: report.expenseBreakdown.slice(0, 6),
            emergencyFund: report.emergencyFund,
            debtsSummary: report.debtsSummary,
            upcomingBillsCount: report.upcomingBills.length,
            smartVariableIncomePlan: report.smartVariableIncomePlan,
          },
          action: {
            tool: 'get_finance_summary',
            summary: `Reviewed ${report.currency} financial summary`,
            entityType: 'finance',
          },
        };
      }

      case 'list_finance_transactions': {
        const kind = typeof args.kind === 'string' ? args.kind : 'all';
        const limit =
          typeof args.limit === 'number'
            ? Math.min(Math.max(Math.round(args.limit), 1), 40)
            : 20;

        let q = userClient
          .from('finance_transactions')
          .select('*')
          .eq('user_id', userId)
          .order('transaction_date', { ascending: false })
          .limit(limit);

        if (kind === 'income' || kind === 'expense') q = q.eq('kind', kind);
        if (typeof args.category === 'string' && args.category.trim()) {
          q = q.eq('category', args.category.trim());
        }
        if (args.work_only === true) q = q.eq('is_work_expense', true);
        if (typeof args.start_date === 'string' && parseYmdStrict(args.start_date)) {
          q = q.gte('transaction_date', args.start_date);
        }
        if (typeof args.end_date === 'string' && parseYmdStrict(args.end_date)) {
          q = q.lte('transaction_date', args.end_date);
        }

        const { data, error } = await q;
        if (error) {
          if (isMissingFinanceTableError(error)) {
            return { output: { error: 'Phase 5 finance tables are not applied in the database yet.' } };
          }
          return { output: { error: 'Unable to load transactions.' } };
        }
        return { output: { count: (data || []).length, transactions: data || [] } };
      }

      case 'get_budgets': {
        const bundle = await loadUserFinanceBundle(userClient, userId);
        const rawCurr =
          typeof args.currency === 'string' ? args.currency.trim().toUpperCase() : '';
        const currency = (SUPPORTED_CURRENCIES as readonly string[]).includes(rawCurr)
          ? rawCurr
          : bundle.preferences.default_currency || 'RWF';
        const report = computeFinanceDashboardReport({
          currency,
          timezone: tz,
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
        return {
          output: {
            currency,
            budgets: report.budgets,
            budgetTotals: report.budgetTotals,
            smartVariableIncomePlan: report.smartVariableIncomePlan,
          },
        };
      }

      case 'list_savings_goals': {
        const bundle = await loadUserFinanceBundle(userClient, userId);
        const rawCurr =
          typeof args.currency === 'string' ? args.currency.trim().toUpperCase() : '';
        const currency = (SUPPORTED_CURRENCIES as readonly string[]).includes(rawCurr)
          ? rawCurr
          : bundle.preferences.default_currency || 'RWF';
        const report = computeFinanceDashboardReport({
          currency,
          timezone: tz,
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
        return {
          output: {
            currency,
            goals: report.savingsGoals,
            emergencyFund: report.emergencyFund,
          },
        };
      }

      case 'list_debts': {
        const dir = typeof args.direction === 'string' ? args.direction : 'all';
        let q = userClient
          .from('financial_debts')
          .select('*')
          .eq('user_id', userId)
          .order('due_date', { ascending: true, nullsFirst: false })
          .limit(40);
        if (dir === 'i_owe' || dir === 'owed_to_me') q = q.eq('direction', dir);
        const { data, error } = await q;
        if (error) {
          if (isMissingFinanceTableError(error)) {
            return { output: { error: 'Phase 5 finance tables are not applied in the database yet.' } };
          }
          return { output: { error: 'Unable to load debts.' } };
        }
        return { output: { count: (data || []).length, debts: data || [] } };
      }

      case 'list_recurring_bills': {
        const status = typeof args.status === 'string' ? args.status : 'active';
        let q = userClient
          .from('recurring_financial_items')
          .select('*')
          .eq('user_id', userId)
          .order('next_due_date', { ascending: true })
          .limit(40);
        if (status === 'active' || status === 'paused' || status === 'cancelled') {
          q = q.eq('status', status);
        }
        const { data, error } = await q;
        if (error) {
          if (isMissingFinanceTableError(error)) {
            return { output: { error: 'Phase 5 finance tables are not applied in the database yet.' } };
          }
          return { output: { error: 'Unable to load recurring bills.' } };
        }
        return { output: { count: (data || []).length, recurringItems: data || [] } };
      }

      case 'record_finance_transaction': {
        const kind = args.kind === 'income' ? 'income' : 'expense';
        const title = typeof args.title === 'string' ? args.title.trim().slice(0, 200) : '';
        const amount = typeof args.amount === 'number' ? args.amount : Number(args.amount);
        const category = typeof args.category === 'string' ? args.category.trim().slice(0, 60) : '';

        if (!title || !category || !Number.isFinite(amount) || amount <= 0) {
          return {
            output: {
              saved: false,
              needsClarification: true,
              error: 'Title, category, and a positive amount are required.',
            },
          };
        }

        const prefs = await ensureFinancePreferences(userClient, userId);
        const rawCurr =
          typeof args.currency === 'string' ? args.currency.trim().toUpperCase() : '';
        const currency = (SUPPORTED_CURRENCIES as readonly string[]).includes(rawCurr)
          ? rawCurr
          : prefs.default_currency || 'RWF';
        const txDate =
          typeof args.transaction_date === 'string' && parseYmdStrict(args.transaction_date)
            ? args.transaction_date
            : getTodayYmdInTimezone(tz);

        if (args.confirmed !== true) {
          return {
            output: {
              saved: false,
              requiresConfirmation: true,
              preview: {
                kind,
                title,
                amount,
                currency,
                category,
                transaction_date: txDate,
                is_work_expense: kind === 'expense' ? Boolean(args.is_work_expense) : false,
              },
              message: `Ask the user to confirm recording ${kind} "${title}" for ${formatMoneyText(amount, currency)} under ${category} on ${txDate}. Note this is a bookkeeping record only.`,
            },
          };
        }

        const { data: created, error } = await userClient
          .from('finance_transactions')
          .insert({
            user_id: userId,
            kind,
            title,
            amount,
            currency,
            category,
            source_or_payee:
              typeof args.source_or_payee === 'string'
                ? args.source_or_payee.trim().slice(0, 120)
                : '',
            payment_method:
              typeof args.payment_method === 'string' &&
              ['cash', 'mobile_money', 'bank', 'card', 'other'].includes(args.payment_method)
                ? args.payment_method
                : 'cash',
            is_work_expense: kind === 'expense' ? Boolean(args.is_work_expense) : false,
            is_essential: kind === 'expense' ? Boolean(args.is_essential) : false,
            status: args.status === 'expected' ? 'expected' : 'completed',
            transaction_date: txDate,
            notes: typeof args.notes === 'string' ? args.notes.trim().slice(0, 2000) : '',
          })
          .select('*')
          .single();

        if (error || !created) {
          return { output: { saved: false, error: 'Unable to save financial transaction.' } };
        }

        return {
          output: { saved: true, transaction: created },
          action: {
            tool: 'record_finance_transaction',
            summary: `Recorded ${kind}: ${created.title} (${formatMoneyText(amount, currency)})`,
            entityType: 'finance',
            entityId: created.id as string,
          },
        };
      }

      case 'create_or_update_budget': {
        const category = typeof args.category === 'string' ? args.category.trim().slice(0, 60) : '';
        const amount = typeof args.amount === 'number' ? args.amount : Number(args.amount);
        const periodType = args.period_type === 'weekly' ? 'weekly' : 'monthly';
        if (!category || !Number.isFinite(amount) || amount <= 0) {
          return {
            output: { saved: false, error: 'Category and a positive budget amount are required.' },
          };
        }

        const prefs = await ensureFinancePreferences(userClient, userId);
        const rawCurr =
          typeof args.currency === 'string' ? args.currency.trim().toUpperCase() : '';
        const currency = (SUPPORTED_CURRENCIES as readonly string[]).includes(rawCurr)
          ? rawCurr
          : prefs.default_currency || 'RWF';

        if (args.confirmed !== true) {
          return {
            output: {
              saved: false,
              requiresConfirmation: true,
              message: `Ask the user to confirm setting a ${periodType} ${category} budget of ${formatMoneyText(amount, currency)}.`,
            },
          };
        }

        const { data: saved, error } = await userClient
          .from('finance_budgets')
          .upsert(
            {
              user_id: userId,
              category,
              period_type: periodType,
              amount,
              currency,
              carry_forward:
                typeof args.carry_forward === 'boolean'
                  ? args.carry_forward
                  : prefs.budget_rollover_mode === 'carry_forward',
              is_active: true,
            },
            { onConflict: 'user_id,category,period_type,currency' }
          )
          .select('*')
          .single();

        if (error || !saved) {
          return { output: { saved: false, error: 'Unable to save budget.' } };
        }

        return {
          output: { saved: true, budget: saved },
          action: {
            tool: 'create_or_update_budget',
            summary: `Set ${periodType} ${category} budget (${formatMoneyText(amount, currency)})`,
            entityType: 'finance',
            entityId: saved.id as string,
          },
        };
      }

      case 'create_savings_goal': {
        const name = typeof args.name === 'string' ? args.name.trim().slice(0, 120) : '';
        const targetAmount =
          typeof args.target_amount === 'number'
            ? args.target_amount
            : Number(args.target_amount);
        if (!name || !Number.isFinite(targetAmount) || targetAmount <= 0) {
          return {
            output: { saved: false, error: 'Goal name and positive target_amount are required.' },
          };
        }

        const prefs = await ensureFinancePreferences(userClient, userId);
        const rawCurr =
          typeof args.currency === 'string' ? args.currency.trim().toUpperCase() : '';
        const currency = (SUPPORTED_CURRENCIES as readonly string[]).includes(rawCurr)
          ? rawCurr
          : prefs.default_currency || 'RWF';

        if (args.confirmed !== true) {
          return {
            output: {
              saved: false,
              requiresConfirmation: true,
              message: `Ask the user to confirm creating savings goal "${name}" with target ${formatMoneyText(targetAmount, currency)}.`,
            },
          };
        }

        const { data: created, error } = await userClient
          .from('savings_goals')
          .insert({
            user_id: userId,
            name,
            goal_type: args.goal_type === 'emergency_fund' ? 'emergency_fund' : 'standard',
            target_amount: targetAmount,
            current_amount: 0,
            currency,
            target_date:
              typeof args.target_date === 'string' && parseYmdStrict(args.target_date)
                ? args.target_date
                : null,
            priority:
              typeof args.priority === 'string' && ['low', 'medium', 'high'].includes(args.priority)
                ? args.priority
                : 'medium',
            description: typeof args.description === 'string' ? args.description.trim().slice(0, 2000) : '',
            status: 'active',
          })
          .select('*')
          .single();

        if (error || !created) {
          return { output: { saved: false, error: 'Unable to create savings goal.' } };
        }

        return {
          output: { saved: true, goal: created },
          action: {
            tool: 'create_savings_goal',
            summary: `Created goal "${created.name}" (${formatMoneyText(targetAmount, currency)})`,
            entityType: 'finance',
            entityId: created.id as string,
          },
        };
      }

      case 'record_savings_contribution': {
        const goalId = typeof args.goal_id === 'string' ? args.goal_id.trim() : '';
        const entryType = args.entry_type === 'withdrawal' ? 'withdrawal' : 'contribution';
        const amount = typeof args.amount === 'number' ? args.amount : Number(args.amount);
        if (!goalId || !Number.isFinite(amount) || amount <= 0) {
          return { output: { saved: false, error: 'goal_id and positive amount are required.' } };
        }

        const { data: goal } = await userClient
          .from('savings_goals')
          .select('id, name, currency, current_amount')
          .eq('id', goalId)
          .eq('user_id', userId)
          .maybeSingle();

        if (!goal) return { output: { saved: false, error: 'Savings goal not found.' } };

        if (args.confirmed !== true) {
          return {
            output: {
              saved: false,
              requiresConfirmation: true,
              message: `Ask the user to confirm recording a ${entryType} of ${formatMoneyText(amount, goal.currency)} on "${goal.name}".`,
            },
          };
        }

        const { data: rpcRes, error } = await userClient.rpc('record_savings_movement', {
          p_goal_id: goalId,
          p_entry_type: entryType,
          p_amount: amount,
          p_contributed_date: getTodayYmdInTimezone(tz),
          p_note: typeof args.note === 'string' ? args.note.trim().slice(0, 1000) : '',
        });

        if (error) {
          return { output: { saved: false, error: error.message || 'Unable to update goal.' } };
        }

        return {
          output: { saved: true, result: rpcRes },
          action: {
            tool: 'record_savings_contribution',
            summary: `${entryType === 'withdrawal' ? 'Withdrew' : 'Saved'} ${formatMoneyText(amount, goal.currency)} on "${goal.name}"`,
            entityType: 'finance',
            entityId: goalId,
          },
        };
      }

      case 'record_debt_repayment': {
        const debtId = typeof args.debt_id === 'string' ? args.debt_id.trim() : '';
        const amount = typeof args.amount === 'number' ? args.amount : Number(args.amount);
        if (!debtId || !Number.isFinite(amount) || amount <= 0) {
          return { output: { saved: false, error: 'debt_id and positive amount are required.' } };
        }

        const { data: debt } = await userClient
          .from('financial_debts')
          .select('id, title, counterparty_name, currency, remaining_amount')
          .eq('id', debtId)
          .eq('user_id', userId)
          .maybeSingle();

        if (!debt) return { output: { saved: false, error: 'Debt record not found.' } };

        if (args.confirmed !== true) {
          return {
            output: {
              saved: false,
              requiresConfirmation: true,
              message: `Ask the user to confirm recording a repayment of ${formatMoneyText(amount, debt.currency)} for "${debt.title}" (${debt.counterparty_name}). Note this updates GENIC bookkeeping only.`,
            },
          };
        }

        const { data: rpcRes, error } = await userClient.rpc('record_debt_repayment', {
          p_debt_id: debtId,
          p_amount: amount,
          p_repayment_date: getTodayYmdInTimezone(tz),
          p_payment_method:
            typeof args.payment_method === 'string' ? args.payment_method : 'mobile_money',
          p_note: typeof args.note === 'string' ? args.note.trim().slice(0, 1000) : '',
        });

        if (error) {
          return { output: { saved: false, error: error.message || 'Unable to record repayment.' } };
        }

        return {
          output: { saved: true, result: rpcRes },
          action: {
            tool: 'record_debt_repayment',
            summary: `Recorded ${formatMoneyText(amount, debt.currency)} repayment on "${debt.title}"`,
            entityType: 'finance',
            entityId: debtId,
          },
        };
      }

      case 'create_finance_reminder': {
        const title = typeof args.title === 'string' ? args.title.trim().slice(0, 200) : '';
        const ymd = parseYmdStrict(String(args.remind_date_local || ''));
        const hmMatch = /^(\d{1,2}):(\d{2})$/.exec(String(args.remind_time_local || '').trim());
        const hour = hmMatch ? Number(hmMatch[1]) : -1;
        const minute = hmMatch ? Number(hmMatch[2]) : -1;

        if (!title || !ymd || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
          return {
            output: {
              saved: false,
              needsClarification: true,
              error: 'Title, YYYY-MM-DD date, and HH:MM time are required for a reminder.',
            },
          };
        }

        const remindIso = zonedDateTimeToUtcIso(ymd.year, ymd.month, ymd.day, hour, minute, tz);
        const { data: created, error } = await userClient
          .from('user_reminders')
          .insert({
            user_id: userId,
            title,
            notes: typeof args.notes === 'string' ? args.notes.trim().slice(0, 2000) : '',
            remind_at: remindIso,
            timezone: tz,
            repeat_interval: 'none',
            status: 'pending',
          })
          .select('*')
          .single();

        if (error || !created) {
          return { output: { saved: false, error: 'Unable to save finance reminder.' } };
        }

        return {
          output: { saved: true, reminder: created },
          action: {
            tool: 'create_finance_reminder',
            summary: `Set finance reminder "${created.title}"`,
            entityType: 'reminder',
            entityId: created.id as string,
          },
        };
      }

      default:
        return { output: { error: `Unknown finance tool: ${params.name}` } };
    }
  } catch (err) {
    const errObj = err as { code?: string; message?: string } | null;
    if (errObj?.code === 'MIGRATION_REQUIRED') {
      return {
        output: {
          error: 'Phase 5 finance tables are not applied yet (migration 005_create_finance_modules.sql).',
        },
      };
    }
    console.error(`[assistantFinanceTools] Tool "${params.name}" failed:`, {
      code: errObj?.code,
      message: errObj?.message || (err instanceof Error ? err.message : String(err)),
    });
    if (errObj?.code === 'FINANCE_QUERY_FAILED') {
      return {
        output: {
          error: 'Unable to read your financial records from the database right now. Please try again.',
        },
      };
    }
    return { output: { error: 'Finance tool execution failed unexpectedly.' } };
  }
}
