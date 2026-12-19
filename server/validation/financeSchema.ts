import { z } from 'zod';

export const SUPPORTED_CURRENCIES = [
  'RWF',
  'USD',
  'EUR',
  'GBP',
  'KES',
  'UGX',
  'TZS',
  'BIF',
  'CAD',
  'ZAR',
] as const;

export const PAYMENT_METHODS = [
  'cash',
  'mobile_money',
  'bank',
  'card',
  'other',
] as const;

export const PERIOD_PRESETS = [
  'today',
  'week',
  'month',
  'last_month',
  'year',
  'custom',
] as const;

const ymdStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.');

export const uuidParamSchema = z.string().uuid('Invalid identifier.');

export const currencySchema = z.enum(SUPPORTED_CURRENCIES);

export const financePreferencesUpdateSchema = z
  .object({
    default_currency: currencySchema.optional(),
    budget_rollover_mode: z.enum(['reset', 'carry_forward']).optional(),
    essential_monthly_estimate: z.number().nonnegative().max(10_000_000_000).nullable().optional(),
    emergency_target_months: z.number().int().min(1).max(24).optional(),
    emergency_target_amount: z.number().positive().max(10_000_000_000).nullable().optional(),
    finance_reminders_enabled: z.boolean().optional(),
  })
  .strict();

export const createCategorySchema = z
  .object({
    kind: z.enum(['income', 'expense']),
    name: z.string().trim().min(1, 'Category name is required.').max(60),
    is_work_default: z.boolean().optional(),
    is_essential: z.boolean().optional(),
  })
  .strict();

export const createTransactionSchema = z
  .object({
    kind: z.enum(['income', 'expense']),
    title: z.string().trim().min(1, 'Title is required.').max(200),
    amount: z.number().positive('Amount must be greater than zero.').max(10_000_000_000),
    currency: currencySchema.optional(),
    category: z.string().trim().min(1, 'Category is required.').max(60),
    source_or_payee: z.string().trim().max(120).optional(),
    payment_method: z.enum(PAYMENT_METHODS).optional(),
    is_work_expense: z.boolean().optional(),
    is_essential: z.boolean().optional(),
    status: z.enum(['completed', 'expected']).optional(),
    transaction_date: ymdStringSchema,
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export const updateTransactionSchema = createTransactionSchema.partial().strict();

export const createBudgetSchema = z
  .object({
    category: z.string().trim().min(1, 'Category is required.').max(60),
    period_type: z.enum(['monthly', 'weekly']).default('monthly'),
    amount: z.number().positive('Budget amount must be greater than zero.').max(10_000_000_000),
    currency: currencySchema.optional(),
    carry_forward: z.boolean().optional(),
    alert_threshold_pct: z.number().int().min(10).max(100).optional(),
    is_active: z.boolean().optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export const updateBudgetSchema = createBudgetSchema.partial().strict();

export const createSavingsGoalSchema = z
  .object({
    name: z.string().trim().min(1, 'Goal name is required.').max(120),
    goal_type: z.enum(['standard', 'emergency_fund']).optional(),
    target_amount: z.number().positive('Target amount must be greater than zero.').max(10_000_000_000),
    current_amount: z.number().nonnegative().max(10_000_000_000).optional(),
    currency: currencySchema.optional(),
    target_date: ymdStringSchema.nullable().optional(),
    priority: z.enum(['low', 'medium', 'high']).optional(),
    description: z.string().trim().max(2000).optional(),
    status: z.enum(['active', 'paused', 'completed']).optional(),
  })
  .strict();

export const updateSavingsGoalSchema = createSavingsGoalSchema.partial().strict();

export const savingsContributionSchema = z
  .object({
    amount: z.number().positive('Amount must be greater than zero.').max(10_000_000_000),
    contributed_date: ymdStringSchema.optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();

export const savingsWithdrawalSchema = z
  .object({
    amount: z.number().positive('Amount must be greater than zero.').max(10_000_000_000),
    contributed_date: ymdStringSchema.optional(),
    note: z.string().trim().max(1000).optional(),
    confirmed: z.literal(true, {
      error: 'Explicit confirmation is required before withdrawing from a savings goal.',
    }),
  })
  .strict();

export const emergencyFundUpdateSchema = z
  .object({
    target_amount: z.number().positive().max(10_000_000_000).optional(),
    emergency_target_months: z.number().int().min(1).max(24).optional(),
    essential_monthly_estimate: z.number().nonnegative().max(10_000_000_000).nullable().optional(),
    currency: currencySchema.optional(),
  })
  .strict();

export const createRecurringItemSchema = z
  .object({
    kind: z.enum(['income', 'expense', 'bill', 'subscription', 'savings_contribution']),
    title: z.string().trim().min(1, 'Title is required.').max(200),
    amount: z.number().positive('Amount must be greater than zero.').max(10_000_000_000),
    currency: currencySchema.optional(),
    category: z.string().trim().min(1).max(60).optional(),
    source_or_payee: z.string().trim().max(120).optional(),
    payment_method: z.enum(PAYMENT_METHODS).optional(),
    is_work_expense: z.boolean().optional(),
    is_essential: z.boolean().optional(),
    goal_id: z.string().uuid().nullable().optional(),
    frequency: z.enum(['daily', 'weekly', 'monthly', 'yearly', 'custom']),
    interval_count: z.number().int().min(1).max(365).optional(),
    next_due_date: ymdStringSchema,
    reminder_days_before: z.number().int().min(0).max(30).optional(),
    auto_create_transaction: z.boolean().optional(),
    status: z.enum(['active', 'paused', 'cancelled']).optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export const updateRecurringItemSchema = createRecurringItemSchema.partial().strict();

export const createDebtSchema = z
  .object({
    direction: z.enum(['i_owe', 'owed_to_me']),
    counterparty_name: z.string().trim().min(1, 'Counterparty name is required.').max(120),
    title: z.string().trim().min(1, 'Title is required.').max(200),
    original_amount: z.number().positive('Amount must be greater than zero.').max(10_000_000_000),
    currency: currencySchema.optional(),
    due_date: ymdStringSchema.nullable().optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export const updateDebtSchema = z
  .object({
    direction: z.enum(['i_owe', 'owed_to_me']).optional(),
    counterparty_name: z.string().trim().min(1).max(120).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    due_date: ymdStringSchema.nullable().optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .strict();

export const recordDebtRepaymentSchema = z
  .object({
    amount: z.number().positive('Repayment amount must be greater than zero.').max(10_000_000_000),
    repayment_date: ymdStringSchema.optional(),
    payment_method: z.enum(PAYMENT_METHODS).optional(),
    note: z.string().trim().max(1000).optional(),
  })
  .strict();

export const insightsRequestSchema = z
  .object({
    period: z.enum(PERIOD_PRESETS).optional(),
    startDate: ymdStringSchema.optional(),
    endDate: ymdStringSchema.optional(),
    currency: currencySchema.optional(),
    question: z.string().trim().max(500).optional(),
  })
  .strict();
