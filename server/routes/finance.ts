import { Router, type Response } from 'express';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  buildCsvDocument,
  computeFinanceDashboardReport,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  formatMoneyText,
  getTodayYmdInTimezone,
  type PeriodPreset,
  type StoredFinanceBudget,
  type StoredFinanceTransaction,
  type StoredFinancialDebt,
  type StoredRecurringFinancialItem,
  type StoredSavingsGoal,
  type SupportedCurrency,
} from '../services/financeEngine.ts';
import {
  buildDefaultFinancePreferences,
  ensureFinancePreferences,
  generateFinanceInsightsWithGemini,
  isMissingFinanceTableError,
  loadUserFinanceBundle,
  processDueRecurringFinancialItemsForUser,
  syncFinanceNotificationsForUser,
} from '../services/financeService.ts';
import { mapGeminiError } from '../services/geminiAssistant.ts';
import { getSafeTimezone } from '../services/productivityService.ts';
import {
  createBudgetSchema,
  createCategorySchema,
  createDebtSchema,
  createRecurringItemSchema,
  createSavingsGoalSchema,
  createTransactionSchema,
  emergencyFundUpdateSchema,
  financePreferencesUpdateSchema,
  insightsRequestSchema,
  PERIOD_PRESETS,
  recordDebtRepaymentSchema,
  savingsContributionSchema,
  savingsWithdrawalSchema,
  SUPPORTED_CURRENCIES,
  updateBudgetSchema,
  updateDebtSchema,
  updateRecurringItemSchema,
  updateSavingsGoalSchema,
  updateTransactionSchema,
  uuidParamSchema,
} from '../validation/financeSchema.ts';

const router = Router();
router.use(requireAuth);

function sendMigrationRequired(res: Response) {
  res.status(503).json({
    code: 'MIGRATION_REQUIRED',
    error:
      'Phase 5 finance database tables have not been created yet. Apply supabase/migrations/005_create_finance_modules.sql in Supabase SQL Editor.',
  });
}

function handleFinanceError(res: Response, err: unknown, fallback: string) {
  if (
    err &&
    typeof err === 'object' &&
    'code' in err &&
    (err as { code?: string }).code === 'MIGRATION_REQUIRED'
  ) {
    sendMigrationRequired(res);
    return;
  }
  if (err && typeof err === 'object' && isMissingFinanceTableError(err as { code?: string })) {
    sendMigrationRequired(res);
    return;
  }
  res.status(500).json({ error: fallback });
}

async function getUserProfileContext(
  userClient: ReturnType<typeof createUserSupabaseClient>,
  userId: string
): Promise<{
  timezone: string;
  language: 'en' | 'rw' | 'fr' | 'sw';
  displayName: string;
}> {
  const { data } = await userClient
    .from('user_profiles')
    .select('timezone, language, display_name, personalization_preferences')
    .eq('id', userId)
    .maybeSingle();

  const tz = getSafeTimezone(typeof data?.timezone === 'string' ? data.timezone : null);
  const pers = (data?.personalization_preferences || {}) as Record<string, unknown>;
  const rawLang =
    typeof pers.response_language === 'string' ? pers.response_language : data?.language;
  const language: 'en' | 'rw' | 'fr' | 'sw' =
    rawLang === 'rw' || rawLang === 'fr' || rawLang === 'sw' ? rawLang : 'en';
  const displayName =
    typeof data?.display_name === 'string' && data.display_name.trim()
      ? data.display_name.trim()
      : 'User';

  return { timezone: tz, language, displayName };
}

function parsePeriodQuery(query: Record<string, unknown>): {
  period: PeriodPreset;
  startDate?: string;
  endDate?: string;
  currency?: SupportedCurrency;
} {
  const rawPeriod = typeof query.period === 'string' ? query.period : 'month';
  const period = (PERIOD_PRESETS as readonly string[]).includes(rawPeriod)
    ? (rawPeriod as PeriodPreset)
    : 'month';
  const startDate =
    typeof query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.startDate)
      ? query.startDate
      : undefined;
  const endDate =
    typeof query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.endDate)
      ? query.endDate
      : undefined;
  const rawCurr = typeof query.currency === 'string' ? query.currency.toUpperCase() : '';
  const currency = (SUPPORTED_CURRENCIES as readonly string[]).includes(rawCurr)
    ? (rawCurr as SupportedCurrency)
    : undefined;
  return { period, startDate, endDate, currency };
}

// 1. Preferences & Categories
router.get('/preferences', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const preferences = await ensureFinancePreferences(userClient, user.id);
    const { data: customCats, error } = await userClient
      .from('finance_categories')
      .select('*')
      .eq('user_id', user.id)
      .order('name');
    if (error && isMissingFinanceTableError(error)) {
      sendMigrationRequired(res);
      return;
    }

    res.json({
      preferences,
      defaultCategories: {
        income: [...DEFAULT_INCOME_CATEGORIES],
        expense: [...DEFAULT_EXPENSE_CATEGORIES],
      },
      customCategories: customCats || [],
    });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to load finance preferences.');
  }
});

router.patch('/preferences', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = financePreferencesUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid finance preferences.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const current = await ensureFinancePreferences(userClient, user.id);
    const payload = {
      ...buildDefaultFinancePreferences(user.id),
      ...current,
      ...parsed.data,
      user_id: user.id,
    };

    const { data, error } = await userClient
      .from('finance_preferences')
      .upsert(payload, { onConflict: 'user_id' })
      .select('*')
      .single();

    if (error || !data) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(400).json({ error: 'Unable to update finance preferences.' });
      return;
    }

    res.json({ preferences: data });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to update finance preferences.');
  }
});

router.post('/categories', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = createCategorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data, error } = await userClient
      .from('finance_categories')
      .insert({
        user_id: user.id,
        kind: parsed.data.kind,
        name: parsed.data.name,
        is_work_default: parsed.data.is_work_default ?? false,
        is_essential: parsed.data.is_essential ?? false,
      })
      .select('*')
      .single();

    if (error || !data) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(400).json({ error: 'Category could not be created (it may already exist).' });
      return;
    }

    res.status(201).json({ category: data });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to create category.');
  }
});

router.delete('/categories/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid category identifier.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data, error } = await userClient
      .from('finance_categories')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(400).json({ error: 'Unable to delete category.' });
      return;
    }
    if (!data) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    res.json({ deletedId: data.id });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to delete category.');
  }
});

// 2. Dashboard Summary & Analytics
router.get('/dashboard', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const userClient = createUserSupabaseClient(req.accessToken!);
  const qp = parsePeriodQuery(req.query as Record<string, unknown>);

  try {
    const profileCtx = await getUserProfileContext(userClient, user.id);
    // Process any due recurring items idempotently before computing report
    await processDueRecurringFinancialItemsForUser(userClient, user.id, profileCtx.timezone).catch(
      () => undefined
    );

    const bundle = await loadUserFinanceBundle(userClient, user.id);
    const activeCurrency = qp.currency || bundle.preferences.default_currency || 'RWF';

    const report = computeFinanceDashboardReport({
      currency: activeCurrency,
      timezone: profileCtx.timezone,
      periodPreset: qp.period,
      startDate: qp.startDate,
      endDate: qp.endDate,
      preferences: bundle.preferences,
      transactions: bundle.transactions,
      budgets: bundle.budgets,
      goals: bundle.goals,
      contributions: bundle.contributions,
      recurringItems: bundle.recurringItems,
      debts: bundle.debts,
      debtRepayments: bundle.debtRepayments,
    });

    // Non-blocking finance alert sync
    await syncFinanceNotificationsForUser(userClient, user.id, profileCtx.timezone, report);

    res.json({
      report,
      preferences: bundle.preferences,
      customCategories: bundle.categories,
    });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to load finance dashboard.');
  }
});

// 3. Real Gemini AI Financial Insights
router.post('/insights', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = insightsRequestSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid insights request.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const [profileCtx, bundle] = await Promise.all([
      getUserProfileContext(userClient, user.id),
      loadUserFinanceBundle(userClient, user.id),
    ]);

    const activeCurrency = parsed.data.currency || bundle.preferences.default_currency || 'RWF';
    const report = computeFinanceDashboardReport({
      currency: activeCurrency,
      timezone: profileCtx.timezone,
      periodPreset: parsed.data.period || 'month',
      startDate: parsed.data.startDate,
      endDate: parsed.data.endDate,
      preferences: bundle.preferences,
      transactions: bundle.transactions,
      budgets: bundle.budgets,
      goals: bundle.goals,
      contributions: bundle.contributions,
      recurringItems: bundle.recurringItems,
      debts: bundle.debts,
      debtRepayments: bundle.debtRepayments,
    });

    const insights = await generateFinanceInsightsWithGemini({
      report,
      language: profileCtx.language,
      displayName: profileCtx.displayName,
      question: parsed.data.question,
    });

    res.json({ insights, currency: activeCurrency, period: report.period });
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'MIGRATION_REQUIRED'
    ) {
      sendMigrationRequired(res);
      return;
    }
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ code: mapped.code, error: mapped.message });
  }
});

// 4. Downloadable CSV Financial Reports
router.get('/reports/export', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const userClient = createUserSupabaseClient(req.accessToken!);
  const qp = parsePeriodQuery(req.query as Record<string, unknown>);
  const reportType =
    typeof req.query.type === 'string' ? req.query.type : 'transactions';

  try {
    const [profileCtx, bundle] = await Promise.all([
      getUserProfileContext(userClient, user.id),
      loadUserFinanceBundle(userClient, user.id),
    ]);
    const activeCurrency = qp.currency || bundle.preferences.default_currency || 'RWF';
    const report = computeFinanceDashboardReport({
      currency: activeCurrency,
      timezone: profileCtx.timezone,
      periodPreset: qp.period,
      startDate: qp.startDate,
      endDate: qp.endDate,
      preferences: bundle.preferences,
      transactions: bundle.transactions,
      budgets: bundle.budgets,
      goals: bundle.goals,
      contributions: bundle.contributions,
      recurringItems: bundle.recurringItems,
      debts: bundle.debts,
      debtRepayments: bundle.debtRepayments,
    });

    let csv = '';
    let filename = `genic-${reportType}-${report.period.startDate}-to-${report.period.endDate}.csv`;

    if (reportType === 'budgets') {
      csv = buildCsvDocument(
        [
          'Category',
          'Period Type',
          'Currency',
          'Base Limit',
          'Carry Forward Added',
          'Effective Limit',
          'Actual Spent',
          'Remaining',
          'Percent Used (%)',
          'Status',
        ],
        report.budgets.map((b) => [
          b.category,
          b.period_type,
          b.currency,
          b.base_amount,
          b.carry_forward_added,
          b.effective_limit,
          b.actual_spent,
          b.remaining,
          b.percent_used,
          b.status,
        ])
      );
    } else if (reportType === 'goals') {
      csv = buildCsvDocument(
        [
          'Goal Name',
          'Type',
          'Currency',
          'Target Amount',
          'Current Saved',
          'Remaining',
          'Progress (%)',
          'Priority',
          'Status',
          'Target Date',
        ],
        report.savingsGoals.map((g) => [
          g.name,
          g.goal_type,
          g.currency,
          g.target_amount_num,
          g.current_amount_num,
          g.remaining_amount,
          g.percent_complete,
          g.priority,
          g.status,
          g.target_date || '',
        ])
      );
    } else if (reportType === 'debts') {
      csv = buildCsvDocument(
        [
          'Direction',
          'Counterparty',
          'Title',
          'Currency',
          'Original Amount',
          'Remaining Amount',
          'Status',
          'Due Date',
          'Notes',
        ],
        bundle.debts.map((d) => [
          d.direction,
          d.counterparty_name,
          d.title,
          d.currency,
          d.original_amount,
          d.remaining_amount,
          d.status,
          d.due_date || '',
          d.notes,
        ])
      );
    } else if (reportType === 'summary') {
      csv = buildCsvDocument(
        ['Metric', 'Currency', 'Period Start', 'Period End', 'Value'],
        [
          ['Gross Income', activeCurrency, report.period.startDate, report.period.endDate, report.summary.grossIncome],
          ['Work-Related Expenses', activeCurrency, report.period.startDate, report.period.endDate, report.summary.workExpenses],
          ['Net Income', activeCurrency, report.period.startDate, report.period.endDate, report.summary.netIncome],
          ['Personal Expenses', activeCurrency, report.period.startDate, report.period.endDate, report.summary.personalExpenses],
          ['Total Operational Expenses', activeCurrency, report.period.startDate, report.period.endDate, report.summary.totalExpenses],
          ['Net Cash Savings', activeCurrency, report.period.startDate, report.period.endDate, report.summary.netCashSavings],
          ['Net Allocated to Savings Goals', activeCurrency, report.period.startDate, report.period.endDate, report.summary.netSavingsAllocatedPeriod],
          ['Remaining Available Money (Period)', activeCurrency, report.period.startDate, report.period.endDate, report.summary.remainingAvailableMoney],
          ['All-Time Available Balance', activeCurrency, '', '', report.summary.allTimeAvailableBalance],
          ['All-Time Savings Goals Held', activeCurrency, '', '', report.summary.allTimeTotalSavingsGoals],
        ]
      );
    } else {
      const kindFilter =
        reportType === 'income' || reportType === 'expense' ? reportType : null;
      const rows = bundle.transactions.filter(
        (tx) =>
          tx.currency === activeCurrency &&
          tx.transaction_date >= report.period.startDate &&
          tx.transaction_date <= report.period.endDate &&
          (!kindFilter || tx.kind === kindFilter)
      );
      csv = buildCsvDocument(
        [
          'Date',
          'Kind',
          'Title',
          'Category',
          'Source / Payee',
          'Amount',
          'Currency',
          'Payment Method',
          'Work Expense',
          'Essential',
          'Status',
          'Notes',
        ],
        rows.map((tx) => [
          tx.transaction_date,
          tx.kind,
          tx.title,
          tx.category,
          tx.source_or_payee,
          tx.amount,
          tx.currency,
          tx.payment_method,
          tx.is_work_expense ? 'Yes' : 'No',
          tx.is_essential ? 'Yes' : 'No',
          tx.status,
          tx.notes,
        ])
      );
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (err) {
    handleFinanceError(res, err, 'Unable to export report.');
  }
});

// 5. Transactions (Income & Expenses)
router.get('/transactions', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const userClient = createUserSupabaseClient(req.accessToken!);

  const kind = typeof req.query.kind === 'string' ? req.query.kind : 'all';
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const status = typeof req.query.status === 'string' ? req.query.status : 'all';
  const workOnly = req.query.workOnly === 'true';
  const personalOnly = req.query.personalOnly === 'true';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const startDate =
    typeof req.query.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.startDate)
      ? req.query.startDate
      : '';
  const endDate =
    typeof req.query.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.endDate)
      ? req.query.endDate
      : '';
  const currency = typeof req.query.currency === 'string' ? req.query.currency.toUpperCase() : '';

  try {
    let q = userClient
      .from('finance_transactions')
      .select('*')
      .eq('user_id', user.id)
      .order('transaction_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(500);

    if (kind === 'income' || kind === 'expense') q = q.eq('kind', kind);
    if (status === 'completed' || status === 'expected') q = q.eq('status', status);
    if (category) q = q.eq('category', category);
    if (currency) q = q.eq('currency', currency);
    if (startDate) q = q.gte('transaction_date', startDate);
    if (endDate) q = q.lte('transaction_date', endDate);
    if (workOnly) q = q.eq('is_work_expense', true);
    if (personalOnly) q = q.eq('is_work_expense', false);

    const { data, error } = await q;
    if (error) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(500).json({ error: 'Unable to load transactions.' });
      return;
    }

    let items = (data || []) as StoredFinanceTransaction[];
    if (search) {
      items = items.filter((tx) =>
        `${tx.title} ${tx.category} ${tx.source_or_payee} ${tx.notes}`
          .toLowerCase()
          .includes(search)
      );
    }

    res.json({ transactions: items });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to load transactions.');
  }
});

router.post('/transactions', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = createTransactionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid transaction payload.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const prefs = await ensureFinancePreferences(userClient, user.id);
    const data = parsed.data;
    const isExpense = data.kind === 'expense';

    const { data: created, error } = await userClient
      .from('finance_transactions')
      .insert({
        user_id: user.id,
        kind: data.kind,
        title: data.title,
        amount: data.amount,
        currency: data.currency || prefs.default_currency || 'RWF',
        category: data.category,
        source_or_payee: data.source_or_payee || '',
        payment_method: data.payment_method || 'cash',
        is_work_expense: isExpense ? Boolean(data.is_work_expense) : false,
        is_essential: isExpense ? Boolean(data.is_essential) : false,
        status: data.status || 'completed',
        transaction_date: data.transaction_date,
        notes: data.notes || '',
      })
      .select('*')
      .single();

    if (error || !created) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(400).json({ error: 'Unable to save transaction.' });
      return;
    }

    res.status(201).json({ transaction: created });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to save transaction.');
  }
});

router.patch('/transactions/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid transaction identifier.' });
    return;
  }
  const parsed = updateTransactionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid transaction update.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const patch: Record<string, unknown> = { ...parsed.data };
    if (patch.kind === 'income') {
      patch.is_work_expense = false;
      patch.is_essential = false;
    }

    const { data: updated, error } = await userClient
      .from('finance_transactions')
      .update(patch)
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(400).json({ error: 'Unable to update transaction.' });
      return;
    }
    if (!updated) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    res.json({ transaction: updated });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to update transaction.');
  }
});

router.post('/transactions/:id/receive', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid transaction identifier.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const profileCtx = await getUserProfileContext(userClient, user.id);
    const todayYmd = getTodayYmdInTimezone(profileCtx.timezone);
    const { data: updated, error } = await userClient
      .from('finance_transactions')
      .update({
        status: 'completed',
        transaction_date:
          typeof req.body?.received_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.received_date)
            ? req.body.received_date
            : todayYmd,
      })
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .eq('kind', 'income')
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to mark expected income as received.' });
      return;
    }
    if (!updated) {
      res.status(404).json({ error: 'Expected income record not found.' });
      return;
    }
    res.json({ transaction: updated });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to confirm income receipt.');
  }
});

router.delete('/transactions/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid transaction identifier.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data, error } = await userClient
      .from('finance_transactions')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to delete transaction.' });
      return;
    }
    if (!data) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    res.json({ deletedId: data.id });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to delete transaction.');
  }
});

// 6. Smart Budgets
router.get('/budgets', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const userClient = createUserSupabaseClient(req.accessToken!);
  const qp = parsePeriodQuery(req.query as Record<string, unknown>);
  try {
    const [profileCtx, bundle] = await Promise.all([
      getUserProfileContext(userClient, user.id),
      loadUserFinanceBundle(userClient, user.id),
    ]);
    const activeCurrency = qp.currency || bundle.preferences.default_currency || 'RWF';
    const report = computeFinanceDashboardReport({
      currency: activeCurrency,
      timezone: profileCtx.timezone,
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
    res.json({
      budgets: report.budgets,
      budgetTotals: report.budgetTotals,
      smartVariableIncomePlan: report.smartVariableIncomePlan,
    });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to load budgets.');
  }
});

router.post('/budgets', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = createBudgetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid budget payload.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const prefs = await ensureFinancePreferences(userClient, user.id);
    const currency = parsed.data.currency || prefs.default_currency || 'RWF';

    const { data, error } = await userClient
      .from('finance_budgets')
      .upsert(
        {
          user_id: user.id,
          category: parsed.data.category,
          period_type: parsed.data.period_type,
          amount: parsed.data.amount,
          currency,
          carry_forward:
            parsed.data.carry_forward ?? prefs.budget_rollover_mode === 'carry_forward',
          alert_threshold_pct: parsed.data.alert_threshold_pct ?? 80,
          is_active: parsed.data.is_active ?? true,
          notes: parsed.data.notes || '',
        },
        { onConflict: 'user_id,category,period_type,currency' }
      )
      .select('*')
      .single();

    if (error || !data) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(400).json({ error: 'Unable to save budget.' });
      return;
    }
    res.status(201).json({ budget: data });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to save budget.');
  }
});

router.patch('/budgets/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid budget identifier.' });
    return;
  }
  const parsed = updateBudgetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid budget update.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data: updated, error } = await userClient
      .from('finance_budgets')
      .update(parsed.data)
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to update budget.' });
      return;
    }
    if (!updated) {
      res.status(404).json({ error: 'Budget not found.' });
      return;
    }
    res.json({ budget: updated as StoredFinanceBudget });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to update budget.');
  }
});

router.delete('/budgets/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid budget identifier.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data, error } = await userClient
      .from('finance_budgets')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to delete budget.' });
      return;
    }
    if (!data) {
      res.status(404).json({ error: 'Budget not found.' });
      return;
    }
    res.json({ deletedId: data.id });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to delete budget.');
  }
});

// 7. Savings Goals & Emergency Fund
router.get('/goals', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const userClient = createUserSupabaseClient(req.accessToken!);
  const qp = parsePeriodQuery(req.query as Record<string, unknown>);
  try {
    const [profileCtx, bundle] = await Promise.all([
      getUserProfileContext(userClient, user.id),
      loadUserFinanceBundle(userClient, user.id),
    ]);
    const activeCurrency = qp.currency || bundle.preferences.default_currency || 'RWF';
    const report = computeFinanceDashboardReport({
      currency: activeCurrency,
      timezone: profileCtx.timezone,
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

    res.json({
      goals: report.savingsGoals,
      contributions: bundle.contributions.slice(0, 100),
      emergencyFund: report.emergencyFund,
    });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to load savings goals.');
  }
});

router.post('/goals', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = createSavingsGoalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid savings goal.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const prefs = await ensureFinancePreferences(userClient, user.id);
    const currency = parsed.data.currency || prefs.default_currency || 'RWF';
    const initialCurrent = parsed.data.current_amount ?? 0;
    const initialStatus =
      parsed.data.status ||
      (initialCurrent >= parsed.data.target_amount ? 'completed' : 'active');

    const { data: created, error } = await userClient
      .from('savings_goals')
      .insert({
        user_id: user.id,
        name: parsed.data.name,
        goal_type: parsed.data.goal_type || 'standard',
        target_amount: parsed.data.target_amount,
        current_amount: initialCurrent,
        currency,
        target_date: parsed.data.target_date ?? null,
        priority: parsed.data.priority || 'medium',
        description: parsed.data.description || '',
        status: initialStatus,
      })
      .select('*')
      .single();

    if (error || !created) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(400).json({ error: 'Unable to create savings goal.' });
      return;
    }

    if (initialCurrent > 0) {
      const profileCtx = await getUserProfileContext(userClient, user.id);
      await userClient.from('savings_contributions').insert({
        user_id: user.id,
        goal_id: created.id,
        entry_type: 'contribution',
        amount: initialCurrent,
        currency,
        note: 'Initial goal balance',
        contributed_date: getTodayYmdInTimezone(profileCtx.timezone),
      });
    }

    res.status(201).json({ goal: created as StoredSavingsGoal });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to create savings goal.');
  }
});

router.patch('/goals/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid goal identifier.' });
    return;
  }
  const parsed = updateSavingsGoalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid goal update.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data: updated, error } = await userClient
      .from('savings_goals')
      .update(parsed.data)
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to update savings goal.' });
      return;
    }
    if (!updated) {
      res.status(404).json({ error: 'Savings goal not found.' });
      return;
    }
    res.json({ goal: updated });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to update savings goal.');
  }
});

router.post('/goals/:id/contribute', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid goal identifier.' });
    return;
  }
  const parsed = savingsContributionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid contribution.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const profileCtx = await getUserProfileContext(userClient, user.id);
    const contribDate =
      parsed.data.contributed_date || getTodayYmdInTimezone(profileCtx.timezone);

    const { data, error } = await userClient.rpc('record_savings_movement', {
      p_goal_id: idParsed.data,
      p_entry_type: 'contribution',
      p_amount: parsed.data.amount,
      p_contributed_date: contribDate,
      p_note: parsed.data.note || '',
    });

    if (error) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(400).json({ error: error.message || 'Unable to record contribution.' });
      return;
    }

    res.status(201).json(data);
  } catch (err) {
    handleFinanceError(res, err, 'Unable to record savings contribution.');
  }
});

router.post('/goals/:id/withdraw', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid goal identifier.' });
    return;
  }
  const parsed = savingsWithdrawalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Withdrawal confirmation required.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const profileCtx = await getUserProfileContext(userClient, user.id);
    const withdrawDate =
      parsed.data.contributed_date || getTodayYmdInTimezone(profileCtx.timezone);

    const { data, error } = await userClient.rpc('record_savings_movement', {
      p_goal_id: idParsed.data,
      p_entry_type: 'withdrawal',
      p_amount: parsed.data.amount,
      p_contributed_date: withdrawDate,
      p_note: parsed.data.note || '',
    });

    if (error) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      if (error.message?.includes('INSUFFICIENT_GOAL_BALANCE')) {
        res.status(400).json({ error: 'Withdrawal amount exceeds the current goal balance.' });
        return;
      }
      res.status(400).json({ error: 'Unable to record withdrawal.' });
      return;
    }

    res.status(201).json(data);
  } catch (err) {
    handleFinanceError(res, err, 'Unable to record savings withdrawal.');
  }
});

router.delete('/goals/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid goal identifier.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data, error } = await userClient
      .from('savings_goals')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to delete savings goal.' });
      return;
    }
    if (!data) {
      res.status(404).json({ error: 'Savings goal not found.' });
      return;
    }
    res.json({ deletedId: data.id });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to delete savings goal.');
  }
});

// Configure or create dedicated Emergency Fund goal & target months
router.patch('/emergency-fund', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = emergencyFundUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid emergency fund settings.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const prefs = await ensureFinancePreferences(userClient, user.id);
    const currency = parsed.data.currency || prefs.default_currency || 'RWF';

    const prefUpdates: Record<string, unknown> = {
      user_id: user.id,
      default_currency: prefs.default_currency,
    };
    if (parsed.data.emergency_target_months !== undefined) {
      prefUpdates.emergency_target_months = parsed.data.emergency_target_months;
    }
    if (parsed.data.essential_monthly_estimate !== undefined) {
      prefUpdates.essential_monthly_estimate = parsed.data.essential_monthly_estimate;
    }
    if (parsed.data.target_amount !== undefined) {
      prefUpdates.emergency_target_amount = parsed.data.target_amount;
    }

    await userClient
      .from('finance_preferences')
      .upsert(prefUpdates, { onConflict: 'user_id' });

    const { data: existingGoal } = await userClient
      .from('savings_goals')
      .select('*')
      .eq('user_id', user.id)
      .eq('goal_type', 'emergency_fund')
      .eq('currency', currency)
      .maybeSingle();

    let goalRow = existingGoal;
    if (parsed.data.target_amount !== undefined) {
      if (existingGoal) {
        const nextStatus =
          Number(existingGoal.current_amount) >= parsed.data.target_amount
            ? 'completed'
            : 'active';
        const { data: updatedGoal } = await userClient
          .from('savings_goals')
          .update({
            target_amount: parsed.data.target_amount,
            status: nextStatus,
          })
          .eq('id', existingGoal.id)
          .eq('user_id', user.id)
          .select('*')
          .single();
        goalRow = updatedGoal;
      } else {
        const { data: createdGoal } = await userClient
          .from('savings_goals')
          .insert({
            user_id: user.id,
            name: 'Emergency Fund',
            goal_type: 'emergency_fund',
            target_amount: parsed.data.target_amount,
            current_amount: 0,
            currency,
            priority: 'high',
            description: 'Safety reserve for essential living costs and unexpected shocks.',
            status: 'active',
          })
          .select('*')
          .single();
        goalRow = createdGoal;
      }
    }

    res.json({ goal: goalRow });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to update emergency fund settings.');
  }
});

// 8. Recurring Transactions & Bills
router.get('/recurring', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data, error } = await userClient
      .from('recurring_financial_items')
      .select('*')
      .eq('user_id', user.id)
      .order('next_due_date', { ascending: true });

    if (error) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(500).json({ error: 'Unable to load recurring financial items.' });
      return;
    }

    res.json({ recurringItems: (data || []) as StoredRecurringFinancialItem[] });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to load recurring items.');
  }
});

router.post('/recurring', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = createRecurringItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid recurring item.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const prefs = await ensureFinancePreferences(userClient, user.id);
    const d = parsed.data;

    const { data: created, error } = await userClient
      .from('recurring_financial_items')
      .insert({
        user_id: user.id,
        kind: d.kind,
        title: d.title,
        amount: d.amount,
        currency: d.currency || prefs.default_currency || 'RWF',
        category: d.category || (d.kind === 'income' ? 'Salary' : d.kind === 'savings_contribution' ? 'Savings contribution' : 'Other'),
        source_or_payee: d.source_or_payee || '',
        payment_method: d.payment_method || 'mobile_money',
        is_work_expense: d.kind === 'expense' || d.kind === 'bill' ? Boolean(d.is_work_expense) : false,
        is_essential: d.kind !== 'income' ? Boolean(d.is_essential) : false,
        goal_id: d.goal_id ?? null,
        frequency: d.frequency,
        interval_count: d.interval_count ?? 1,
        next_due_date: d.next_due_date,
        reminder_days_before: d.reminder_days_before ?? 2,
        auto_create_transaction: d.auto_create_transaction ?? true,
        status: d.status || 'active',
        notes: d.notes || '',
      })
      .select('*')
      .single();

    if (error || !created) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(400).json({ error: 'Unable to save recurring item.' });
      return;
    }

    res.status(201).json({ recurringItem: created });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to save recurring item.');
  }
});

router.patch('/recurring/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid recurring item identifier.' });
    return;
  }
  const parsed = updateRecurringItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid recurring item update.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data: updated, error } = await userClient
      .from('recurring_financial_items')
      .update(parsed.data)
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to update recurring item.' });
      return;
    }
    if (!updated) {
      res.status(404).json({ error: 'Recurring item not found.' });
      return;
    }
    res.json({ recurringItem: updated });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to update recurring item.');
  }
});

router.delete('/recurring/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid recurring item identifier.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data, error } = await userClient
      .from('recurring_financial_items')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to delete recurring item.' });
      return;
    }
    if (!data) {
      res.status(404).json({ error: 'Recurring item not found.' });
      return;
    }
    res.json({ deletedId: data.id });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to delete recurring item.');
  }
});

router.post('/recurring/process', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const profileCtx = await getUserProfileContext(userClient, user.id);
    const result = await processDueRecurringFinancialItemsForUser(
      userClient,
      user.id,
      profileCtx.timezone
    );
    const notifResult = await syncFinanceNotificationsForUser(
      userClient,
      user.id,
      profileCtx.timezone
    );
    res.json({
      processedOccurrences: result.processedOccurrences,
      notificationsDelivered: notifResult.deliveredCount,
    });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to process due recurring items.');
  }
});

// 9. Debts & Money Owed
router.get('/debts', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const [debtRes, repRes] = await Promise.all([
      userClient
        .from('financial_debts')
        .select('*')
        .eq('user_id', user.id)
        .order('due_date', { ascending: true, nullsFirst: false }),
      userClient
        .from('debt_repayments')
        .select('*')
        .eq('user_id', user.id)
        .order('repayment_date', { ascending: false })
        .limit(200),
    ]);

    if (debtRes.error && isMissingFinanceTableError(debtRes.error)) {
      sendMigrationRequired(res);
      return;
    }

    res.json({
      debts: (debtRes.data || []) as StoredFinancialDebt[],
      repayments: repRes.data || [],
    });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to load debts.');
  }
});

router.post('/debts', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const parsed = createDebtSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid debt entry.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const prefs = await ensureFinancePreferences(userClient, user.id);
    const { data: created, error } = await userClient
      .from('financial_debts')
      .insert({
        user_id: user.id,
        direction: parsed.data.direction,
        counterparty_name: parsed.data.counterparty_name,
        title: parsed.data.title,
        original_amount: parsed.data.original_amount,
        remaining_amount: parsed.data.original_amount,
        currency: parsed.data.currency || prefs.default_currency || 'RWF',
        due_date: parsed.data.due_date ?? null,
        status: 'active',
        notes: parsed.data.notes || '',
      })
      .select('*')
      .single();

    if (error || !created) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      res.status(400).json({ error: 'Unable to save debt record.' });
      return;
    }

    // Optional reminder notification preview log handled automatically on sync when due_date is set
    res.status(201).json({ debt: created, summaryText: formatMoneyText(Number(created.original_amount), created.currency) });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to save debt record.');
  }
});

router.patch('/debts/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid debt identifier.' });
    return;
  }
  const parsed = updateDebtSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid debt update.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data: updated, error } = await userClient
      .from('financial_debts')
      .update(parsed.data)
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('*')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to update debt record.' });
      return;
    }
    if (!updated) {
      res.status(404).json({ error: 'Debt record not found.' });
      return;
    }
    res.json({ debt: updated });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to update debt record.');
  }
});

router.post('/debts/:id/repay', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid debt identifier.' });
    return;
  }
  const parsed = recordDebtRepaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid repayment payload.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const profileCtx = await getUserProfileContext(userClient, user.id);
    const repayDate = parsed.data.repayment_date || getTodayYmdInTimezone(profileCtx.timezone);

    const { data, error } = await userClient.rpc('record_debt_repayment', {
      p_debt_id: idParsed.data,
      p_amount: parsed.data.amount,
      p_repayment_date: repayDate,
      p_payment_method: parsed.data.payment_method || 'mobile_money',
      p_note: parsed.data.note || '',
    });

    if (error) {
      if (isMissingFinanceTableError(error)) {
        sendMigrationRequired(res);
        return;
      }
      if (error.message?.includes('REPAYMENT_EXCEEDS_REMAINING')) {
        res.status(400).json({ error: 'Repayment amount exceeds remaining debt balance.' });
        return;
      }
      res.status(400).json({ error: 'Unable to record repayment.' });
      return;
    }

    res.status(201).json(data);
  } catch (err) {
    handleFinanceError(res, err, 'Unable to record debt repayment.');
  }
});

router.delete('/debts/:id', async (req: AuthenticatedRequest, res: Response) => {
  const user = req.authUser!;
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid debt identifier.' });
    return;
  }

  const userClient = createUserSupabaseClient(req.accessToken!);
  try {
    const { data, error } = await userClient
      .from('financial_debts')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', user.id)
      .select('id')
      .maybeSingle();

    if (error) {
      res.status(400).json({ error: 'Unable to delete debt record.' });
      return;
    }
    if (!data) {
      res.status(404).json({ error: 'Debt record not found.' });
      return;
    }
    res.json({ deletedId: data.id });
  } catch (err) {
    handleFinanceError(res, err, 'Unable to delete debt record.');
  }
});

export default router;
