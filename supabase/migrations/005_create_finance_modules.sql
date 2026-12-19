-- GENIC Phase 5 Migration: Personal Finance, Net Income, Smart Budgeting, Savings, Emergency Fund, Recurring Bills, and Debts
-- Execute this migration in your Supabase SQL Editor.

-- 1. finance_preferences (one row per user)
CREATE TABLE IF NOT EXISTS public.finance_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  default_currency TEXT NOT NULL DEFAULT 'RWF' CHECK (default_currency IN ('RWF', 'USD', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'BIF', 'CAD', 'ZAR')),
  budget_rollover_mode TEXT NOT NULL DEFAULT 'reset' CHECK (budget_rollover_mode IN ('reset', 'carry_forward')),
  essential_monthly_estimate NUMERIC(14,2) CHECK (essential_monthly_estimate IS NULL OR essential_monthly_estimate >= 0),
  emergency_target_months INTEGER NOT NULL DEFAULT 3 CHECK (emergency_target_months BETWEEN 1 AND 24),
  emergency_target_amount NUMERIC(14,2) CHECK (emergency_target_amount IS NULL OR emergency_target_amount > 0),
  finance_reminders_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.finance_preferences IS 'Per-user finance currency, rollover, emergency fund target, and alert preferences for GENIC Phase 5.';

DROP TRIGGER IF EXISTS trg_finance_preferences_updated_at ON public.finance_preferences;
CREATE TRIGGER trg_finance_preferences_updated_at
  BEFORE UPDATE ON public.finance_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.finance_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_preferences FROM anon;
REVOKE ALL ON public.finance_preferences FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.finance_preferences TO authenticated;

DROP POLICY IF EXISTS "Users can view own finance preferences" ON public.finance_preferences;
CREATE POLICY "Users can view own finance preferences"
  ON public.finance_preferences FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own finance preferences" ON public.finance_preferences;
CREATE POLICY "Users can insert own finance preferences"
  ON public.finance_preferences FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own finance preferences" ON public.finance_preferences;
CREATE POLICY "Users can update own finance preferences"
  ON public.finance_preferences FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own finance preferences" ON public.finance_preferences;
CREATE POLICY "Users can delete own finance preferences"
  ON public.finance_preferences FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 2. finance_categories (custom categories per user)
CREATE TABLE IF NOT EXISTS public.finance_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  is_work_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_essential BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_finance_categories_user_kind_name UNIQUE (user_id, kind, name)
);

COMMENT ON TABLE public.finance_categories IS 'User-defined custom income and expense categories for GENIC Phase 5.';

CREATE INDEX IF NOT EXISTS idx_finance_categories_user_kind
  ON public.finance_categories (user_id, kind, name);

DROP TRIGGER IF EXISTS trg_finance_categories_updated_at ON public.finance_categories;
CREATE TRIGGER trg_finance_categories_updated_at
  BEFORE UPDATE ON public.finance_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.finance_categories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_categories FROM anon;
REVOKE ALL ON public.finance_categories FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.finance_categories TO authenticated;

DROP POLICY IF EXISTS "Users can view own finance categories" ON public.finance_categories;
CREATE POLICY "Users can view own finance categories"
  ON public.finance_categories FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own finance categories" ON public.finance_categories;
CREATE POLICY "Users can insert own finance categories"
  ON public.finance_categories FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own finance categories" ON public.finance_categories;
CREATE POLICY "Users can update own finance categories"
  ON public.finance_categories FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own finance categories" ON public.finance_categories;
CREATE POLICY "Users can delete own finance categories"
  ON public.finance_categories FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 3. savings_goals (created before recurring_financial_items so FK is valid)
CREATE TABLE IF NOT EXISTS public.savings_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  goal_type TEXT NOT NULL DEFAULT 'standard' CHECK (goal_type IN ('standard', 'emergency_fund')),
  target_amount NUMERIC(14,2) NOT NULL CHECK (target_amount > 0),
  current_amount NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'RWF' CHECK (currency IN ('RWF', 'USD', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'BIF', 'CAD', 'ZAR')),
  target_date DATE,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high')),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.savings_goals IS 'Private per-user savings goals and emergency fund targets for GENIC Phase 5.';

CREATE INDEX IF NOT EXISTS idx_savings_goals_user_status
  ON public.savings_goals (user_id, status, goal_type, priority);

DROP TRIGGER IF EXISTS trg_savings_goals_updated_at ON public.savings_goals;
CREATE TRIGGER trg_savings_goals_updated_at
  BEFORE UPDATE ON public.savings_goals
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.savings_goals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.savings_goals FROM anon;
REVOKE ALL ON public.savings_goals FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.savings_goals TO authenticated;

DROP POLICY IF EXISTS "Users can view own savings goals" ON public.savings_goals;
CREATE POLICY "Users can view own savings goals"
  ON public.savings_goals FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own savings goals" ON public.savings_goals;
CREATE POLICY "Users can insert own savings goals"
  ON public.savings_goals FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own savings goals" ON public.savings_goals;
CREATE POLICY "Users can update own savings goals"
  ON public.savings_goals FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own savings goals" ON public.savings_goals;
CREATE POLICY "Users can delete own savings goals"
  ON public.savings_goals FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 4. recurring_financial_items
CREATE TABLE IF NOT EXISTS public.recurring_financial_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('income', 'expense', 'bill', 'subscription', 'savings_contribution')),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'RWF' CHECK (currency IN ('RWF', 'USD', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'BIF', 'CAD', 'ZAR')),
  category TEXT NOT NULL DEFAULT 'Other' CHECK (char_length(btrim(category)) BETWEEN 1 AND 60),
  source_or_payee TEXT NOT NULL DEFAULT '' CHECK (char_length(source_or_payee) <= 120),
  payment_method TEXT NOT NULL DEFAULT 'mobile_money' CHECK (payment_method IN ('cash', 'mobile_money', 'bank', 'card', 'other')),
  is_work_expense BOOLEAN NOT NULL DEFAULT FALSE,
  is_essential BOOLEAN NOT NULL DEFAULT FALSE,
  goal_id UUID REFERENCES public.savings_goals(id) ON DELETE SET NULL,
  frequency TEXT NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly', 'yearly', 'custom')),
  interval_count INTEGER NOT NULL DEFAULT 1 CHECK (interval_count BETWEEN 1 AND 365),
  next_due_date DATE NOT NULL,
  last_processed_date DATE,
  reminder_days_before INTEGER NOT NULL DEFAULT 2 CHECK (reminder_days_before BETWEEN 0 AND 30),
  auto_create_transaction BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'cancelled')),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.recurring_financial_items IS 'Recurring income, expenses, bills, subscriptions, and scheduled savings transfers for GENIC Phase 5.';

CREATE INDEX IF NOT EXISTS idx_recurring_financial_user_status_due
  ON public.recurring_financial_items (user_id, status, next_due_date ASC);

CREATE INDEX IF NOT EXISTS idx_recurring_financial_active_due
  ON public.recurring_financial_items (status, next_due_date ASC)
  WHERE status = 'active';

DROP TRIGGER IF EXISTS trg_recurring_financial_items_updated_at ON public.recurring_financial_items;
CREATE TRIGGER trg_recurring_financial_items_updated_at
  BEFORE UPDATE ON public.recurring_financial_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.recurring_financial_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recurring_financial_items FROM anon;
REVOKE ALL ON public.recurring_financial_items FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recurring_financial_items TO authenticated;

DROP POLICY IF EXISTS "Users can view own recurring items" ON public.recurring_financial_items;
CREATE POLICY "Users can view own recurring items"
  ON public.recurring_financial_items FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own recurring items" ON public.recurring_financial_items;
CREATE POLICY "Users can insert own recurring items"
  ON public.recurring_financial_items FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      goal_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.savings_goals g
        WHERE g.id = goal_id AND g.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can update own recurring items" ON public.recurring_financial_items;
CREATE POLICY "Users can update own recurring items"
  ON public.recurring_financial_items FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      goal_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.savings_goals g
        WHERE g.id = goal_id AND g.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can delete own recurring items" ON public.recurring_financial_items;
CREATE POLICY "Users can delete own recurring items"
  ON public.recurring_financial_items FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 5. finance_transactions
CREATE TABLE IF NOT EXISTS public.finance_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'RWF' CHECK (currency IN ('RWF', 'USD', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'BIF', 'CAD', 'ZAR')),
  category TEXT NOT NULL CHECK (char_length(btrim(category)) BETWEEN 1 AND 60),
  source_or_payee TEXT NOT NULL DEFAULT '' CHECK (char_length(source_or_payee) <= 120),
  payment_method TEXT NOT NULL DEFAULT 'cash' CHECK (payment_method IN ('cash', 'mobile_money', 'bank', 'card', 'other')),
  is_work_expense BOOLEAN NOT NULL DEFAULT FALSE,
  is_essential BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'expected')),
  transaction_date DATE NOT NULL,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  recurring_item_id UUID REFERENCES public.recurring_financial_items(id) ON DELETE SET NULL,
  dedupe_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.finance_transactions IS 'Private per-user income and expense ledger for GENIC Phase 5.';

CREATE INDEX IF NOT EXISTS idx_finance_transactions_user_date
  ON public.finance_transactions (user_id, transaction_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_finance_transactions_user_kind_status
  ON public.finance_transactions (user_id, kind, status, currency, transaction_date DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_finance_transactions_user_dedupe
  ON public.finance_transactions (user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

DROP TRIGGER IF EXISTS trg_finance_transactions_updated_at ON public.finance_transactions;
CREATE TRIGGER trg_finance_transactions_updated_at
  BEFORE UPDATE ON public.finance_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.finance_transactions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_transactions FROM anon;
REVOKE ALL ON public.finance_transactions FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.finance_transactions TO authenticated;

DROP POLICY IF EXISTS "Users can view own transactions" ON public.finance_transactions;
CREATE POLICY "Users can view own transactions"
  ON public.finance_transactions FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own transactions" ON public.finance_transactions;
CREATE POLICY "Users can insert own transactions"
  ON public.finance_transactions FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND (
      recurring_item_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.recurring_financial_items r
        WHERE r.id = recurring_item_id AND r.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can update own transactions" ON public.finance_transactions;
CREATE POLICY "Users can update own transactions"
  ON public.finance_transactions FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND (
      recurring_item_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.recurring_financial_items r
        WHERE r.id = recurring_item_id AND r.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Users can delete own transactions" ON public.finance_transactions;
CREATE POLICY "Users can delete own transactions"
  ON public.finance_transactions FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 6. finance_budgets
CREATE TABLE IF NOT EXISTS public.finance_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (char_length(btrim(category)) BETWEEN 1 AND 60),
  period_type TEXT NOT NULL DEFAULT 'monthly' CHECK (period_type IN ('monthly', 'weekly')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'RWF' CHECK (currency IN ('RWF', 'USD', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'BIF', 'CAD', 'ZAR')),
  carry_forward BOOLEAN NOT NULL DEFAULT FALSE,
  alert_threshold_pct INTEGER NOT NULL DEFAULT 80 CHECK (alert_threshold_pct BETWEEN 10 AND 100),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_finance_budgets_user_cat_period_curr UNIQUE (user_id, category, period_type, currency)
);

COMMENT ON TABLE public.finance_budgets IS 'Monthly and weekly category budgets with carry-forward and alert thresholds for GENIC Phase 5.';

CREATE INDEX IF NOT EXISTS idx_finance_budgets_user_active
  ON public.finance_budgets (user_id, is_active, period_type);

DROP TRIGGER IF EXISTS trg_finance_budgets_updated_at ON public.finance_budgets;
CREATE TRIGGER trg_finance_budgets_updated_at
  BEFORE UPDATE ON public.finance_budgets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.finance_budgets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.finance_budgets FROM anon;
REVOKE ALL ON public.finance_budgets FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.finance_budgets TO authenticated;

DROP POLICY IF EXISTS "Users can view own budgets" ON public.finance_budgets;
CREATE POLICY "Users can view own budgets"
  ON public.finance_budgets FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own budgets" ON public.finance_budgets;
CREATE POLICY "Users can insert own budgets"
  ON public.finance_budgets FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own budgets" ON public.finance_budgets;
CREATE POLICY "Users can update own budgets"
  ON public.finance_budgets FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own budgets" ON public.finance_budgets;
CREATE POLICY "Users can delete own budgets"
  ON public.finance_budgets FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 7. savings_contributions
CREATE TABLE IF NOT EXISTS public.savings_contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  goal_id UUID NOT NULL REFERENCES public.savings_goals(id) ON DELETE CASCADE,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('contribution', 'withdrawal')),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'RWF' CHECK (currency IN ('RWF', 'USD', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'BIF', 'CAD', 'ZAR')),
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  contributed_date DATE NOT NULL DEFAULT CURRENT_DATE,
  recurring_item_id UUID REFERENCES public.recurring_financial_items(id) ON DELETE SET NULL,
  dedupe_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.savings_contributions IS 'Audit ledger of savings goal contributions and withdrawals for GENIC Phase 5.';

CREATE INDEX IF NOT EXISTS idx_savings_contributions_user_goal_date
  ON public.savings_contributions (user_id, goal_id, contributed_date DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_savings_contributions_user_dedupe
  ON public.savings_contributions (user_id, dedupe_key)
  WHERE dedupe_key IS NOT NULL;

DROP TRIGGER IF EXISTS trg_savings_contributions_updated_at ON public.savings_contributions;
CREATE TRIGGER trg_savings_contributions_updated_at
  BEFORE UPDATE ON public.savings_contributions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.savings_contributions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.savings_contributions FROM anon;
REVOKE ALL ON public.savings_contributions FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.savings_contributions TO authenticated;

DROP POLICY IF EXISTS "Users can view own savings contributions" ON public.savings_contributions;
CREATE POLICY "Users can view own savings contributions"
  ON public.savings_contributions FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own savings contributions" ON public.savings_contributions;
CREATE POLICY "Users can insert own savings contributions"
  ON public.savings_contributions FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.savings_goals g
      WHERE g.id = goal_id AND g.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update own savings contributions" ON public.savings_contributions;
CREATE POLICY "Users can update own savings contributions"
  ON public.savings_contributions FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.savings_goals g
      WHERE g.id = goal_id AND g.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own savings contributions" ON public.savings_contributions;
CREATE POLICY "Users can delete own savings contributions"
  ON public.savings_contributions FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 8. financial_debts
CREATE TABLE IF NOT EXISTS public.financial_debts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  direction TEXT NOT NULL CHECK (direction IN ('i_owe', 'owed_to_me')),
  counterparty_name TEXT NOT NULL CHECK (char_length(btrim(counterparty_name)) BETWEEN 1 AND 120),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  original_amount NUMERIC(14,2) NOT NULL CHECK (original_amount > 0),
  remaining_amount NUMERIC(14,2) NOT NULL CHECK (remaining_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'RWF' CHECK (currency IN ('RWF', 'USD', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'BIF', 'CAD', 'ZAR')),
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'partially_paid', 'paid_off')),
  notes TEXT NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_financial_debts_remaining CHECK (remaining_amount <= original_amount)
);

COMMENT ON TABLE public.financial_debts IS 'Debts owed by user and money owed to user for GENIC Phase 5.';

CREATE INDEX IF NOT EXISTS idx_financial_debts_user_direction_status
  ON public.financial_debts (user_id, direction, status, due_date ASC NULLS LAST);

DROP TRIGGER IF EXISTS trg_financial_debts_updated_at ON public.financial_debts;
CREATE TRIGGER trg_financial_debts_updated_at
  BEFORE UPDATE ON public.financial_debts
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.financial_debts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.financial_debts FROM anon;
REVOKE ALL ON public.financial_debts FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.financial_debts TO authenticated;

DROP POLICY IF EXISTS "Users can view own debts" ON public.financial_debts;
CREATE POLICY "Users can view own debts"
  ON public.financial_debts FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own debts" ON public.financial_debts;
CREATE POLICY "Users can insert own debts"
  ON public.financial_debts FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own debts" ON public.financial_debts;
CREATE POLICY "Users can update own debts"
  ON public.financial_debts FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own debts" ON public.financial_debts;
CREATE POLICY "Users can delete own debts"
  ON public.financial_debts FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 9. debt_repayments
CREATE TABLE IF NOT EXISTS public.debt_repayments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  debt_id UUID NOT NULL REFERENCES public.financial_debts(id) ON DELETE CASCADE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency TEXT NOT NULL DEFAULT 'RWF' CHECK (currency IN ('RWF', 'USD', 'EUR', 'GBP', 'KES', 'UGX', 'TZS', 'BIF', 'CAD', 'ZAR')),
  repayment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  payment_method TEXT NOT NULL DEFAULT 'mobile_money' CHECK (payment_method IN ('cash', 'mobile_money', 'bank', 'card', 'other')),
  note TEXT NOT NULL DEFAULT '' CHECK (char_length(note) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.debt_repayments IS 'Audit history of partial and full debt repayments for GENIC Phase 5.';

CREATE INDEX IF NOT EXISTS idx_debt_repayments_user_debt_date
  ON public.debt_repayments (user_id, debt_id, repayment_date DESC);

DROP TRIGGER IF EXISTS trg_debt_repayments_updated_at ON public.debt_repayments;
CREATE TRIGGER trg_debt_repayments_updated_at
  BEFORE UPDATE ON public.debt_repayments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.debt_repayments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.debt_repayments FROM anon;
REVOKE ALL ON public.debt_repayments FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.debt_repayments TO authenticated;

DROP POLICY IF EXISTS "Users can view own debt repayments" ON public.debt_repayments;
CREATE POLICY "Users can view own debt repayments"
  ON public.debt_repayments FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own debt repayments" ON public.debt_repayments;
CREATE POLICY "Users can insert own debt repayments"
  ON public.debt_repayments FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.financial_debts d
      WHERE d.id = debt_id AND d.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update own debt repayments" ON public.debt_repayments;
CREATE POLICY "Users can update own debt repayments"
  ON public.debt_repayments FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.financial_debts d
      WHERE d.id = debt_id AND d.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own debt repayments" ON public.debt_repayments;
CREATE POLICY "Users can delete own debt repayments"
  ON public.debt_repayments FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 10. Atomic RPC functions (SECURITY INVOKER — runs strictly with caller RLS / auth.uid())
CREATE OR REPLACE FUNCTION public.record_savings_movement(
  p_goal_id UUID,
  p_entry_type TEXT,
  p_amount NUMERIC,
  p_contributed_date DATE DEFAULT CURRENT_DATE,
  p_note TEXT DEFAULT '',
  p_recurring_item_id UUID DEFAULT NULL,
  p_dedupe_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_goal public.savings_goals%ROWTYPE;
  v_existing public.savings_contributions%ROWTYPE;
  v_contrib public.savings_contributions%ROWTYPE;
  v_new_amount NUMERIC(14,2);
  v_new_status TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  IF p_entry_type NOT IN ('contribution', 'withdrawal') THEN
    RAISE EXCEPTION 'INVALID_ENTRY_TYPE';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;

  SELECT * INTO v_goal
  FROM public.savings_goals
  WHERE id = p_goal_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GOAL_NOT_FOUND';
  END IF;

  IF p_dedupe_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public.savings_contributions
    WHERE user_id = v_user_id AND dedupe_key = p_dedupe_key;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'goal', to_jsonb(v_goal),
        'contribution', to_jsonb(v_existing),
        'deduplicated', true
      );
    END IF;
  END IF;

  IF p_entry_type = 'contribution' THEN
    v_new_amount := v_goal.current_amount + p_amount;
  ELSE
    IF v_goal.current_amount < p_amount THEN
      RAISE EXCEPTION 'INSUFFICIENT_GOAL_BALANCE';
    END IF;
    v_new_amount := v_goal.current_amount - p_amount;
  END IF;

  IF v_new_amount >= v_goal.target_amount THEN
    v_new_status := 'completed';
  ELSIF v_goal.status = 'completed' THEN
    v_new_status := 'active';
  ELSE
    v_new_status := v_goal.status;
  END IF;

  INSERT INTO public.savings_contributions (
    user_id, goal_id, entry_type, amount, currency, note, contributed_date, recurring_item_id, dedupe_key
  )
  VALUES (
    v_user_id, p_goal_id, p_entry_type, p_amount, v_goal.currency, COALESCE(p_note, ''), COALESCE(p_contributed_date, CURRENT_DATE), p_recurring_item_id, p_dedupe_key
  )
  RETURNING * INTO v_contrib;

  UPDATE public.savings_goals
  SET current_amount = v_new_amount, status = v_new_status
  WHERE id = p_goal_id AND user_id = v_user_id
  RETURNING * INTO v_goal;

  RETURN jsonb_build_object(
    'goal', to_jsonb(v_goal),
    'contribution', to_jsonb(v_contrib),
    'deduplicated', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_savings_movement(UUID, TEXT, NUMERIC, DATE, TEXT, UUID, TEXT) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.record_savings_movement(UUID, TEXT, NUMERIC, DATE, TEXT, UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_debt_repayment(
  p_debt_id UUID,
  p_amount NUMERIC,
  p_repayment_date DATE DEFAULT CURRENT_DATE,
  p_payment_method TEXT DEFAULT 'mobile_money',
  p_note TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_debt public.financial_debts%ROWTYPE;
  v_repayment public.debt_repayments%ROWTYPE;
  v_new_remaining NUMERIC(14,2);
  v_new_status TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;

  SELECT * INTO v_debt
  FROM public.financial_debts
  WHERE id = p_debt_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'DEBT_NOT_FOUND';
  END IF;

  IF p_amount > v_debt.remaining_amount THEN
    RAISE EXCEPTION 'REPAYMENT_EXCEEDS_REMAINING';
  END IF;

  v_new_remaining := v_debt.remaining_amount - p_amount;
  IF v_new_remaining = 0 THEN
    v_new_status := 'paid_off';
  ELSE
    v_new_status := 'partially_paid';
  END IF;

  INSERT INTO public.debt_repayments (
    user_id, debt_id, amount, currency, repayment_date, payment_method, note
  )
  VALUES (
    v_user_id, p_debt_id, p_amount, v_debt.currency, COALESCE(p_repayment_date, CURRENT_DATE), COALESCE(p_payment_method, 'mobile_money'), COALESCE(p_note, '')
  )
  RETURNING * INTO v_repayment;

  UPDATE public.financial_debts
  SET remaining_amount = v_new_remaining, status = v_new_status
  WHERE id = p_debt_id AND user_id = v_user_id
  RETURNING * INTO v_debt;

  RETURN jsonb_build_object(
    'debt', to_jsonb(v_debt),
    'repayment', to_jsonb(v_repayment)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_debt_repayment(UUID, NUMERIC, DATE, TEXT, TEXT) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.record_debt_repayment(UUID, NUMERIC, DATE, TEXT, TEXT) TO authenticated;

-- 11. Extend Phase 4 user_notifications constraints cleanly for Phase 5 finance alerts
ALTER TABLE public.user_notifications
  DROP CONSTRAINT IF EXISTS user_notifications_kind_check;

ALTER TABLE public.user_notifications
  ADD CONSTRAINT user_notifications_kind_check
  CHECK (kind IN ('task_reminder', 'event_reminder', 'reminder', 'system', 'finance_bill', 'budget_alert', 'debt_reminder'));

ALTER TABLE public.user_notifications
  DROP CONSTRAINT IF EXISTS user_notifications_source_type_check;

ALTER TABLE public.user_notifications
  ADD CONSTRAINT user_notifications_source_type_check
  CHECK (source_type IN ('task', 'event', 'reminder', 'system', 'finance_recurring', 'finance_budget', 'finance_debt'));
