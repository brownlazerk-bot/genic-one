-- GENIC Phase 8 Migration: Personal Goals & Unified Activity Log
-- Execute this migration in your Supabase SQL Editor.
-- Does NOT modify any existing migrations (001-007).
-- Security guarantees:
--   - Strict RLS ensures every user can only access their own goals, milestones, links, preferences, and activity logs.
--   - Personal Goals remain strictly separate from Finance savings_goals (optional linking only via goal_links / linked_savings_goal_id).
--   - Activity logs never store passwords, API keys, tokens, private message contents, or sensitive financial details.

-- 1. user_goals
CREATE TABLE IF NOT EXISTS public.user_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  category TEXT NOT NULL DEFAULT 'Personal' CHECK (
    category IN (
      'Personal',
      'Career',
      'Education',
      'Business',
      'Health & Fitness',
      'Family',
      'Financial',
      'Travel',
      'Other'
    )
  ),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'completed', 'archived')),
  progress_mode TEXT NOT NULL DEFAULT 'auto' CHECK (progress_mode IN ('auto', 'manual')),
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  start_date DATE,
  target_date DATE,
  linked_savings_goal_id UUID REFERENCES public.savings_goals(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_user_goals_dates CHECK (target_date IS NULL OR start_date IS NULL OR target_date >= start_date)
);

COMMENT ON TABLE public.user_goals IS 'Personal life goals for GENIC Phase 8 (strictly separate from Finance savings_goals).';

CREATE INDEX IF NOT EXISTS idx_user_goals_user_status
  ON public.user_goals (user_id, status, target_date ASC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_user_goals_user_category
  ON public.user_goals (user_id, category, created_at DESC);

DROP TRIGGER IF EXISTS trg_user_goals_updated_at ON public.user_goals;
CREATE TRIGGER trg_user_goals_updated_at
  BEFORE UPDATE ON public.user_goals
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_goals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_goals FROM anon;
REVOKE ALL ON public.user_goals FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_goals TO authenticated;

DROP POLICY IF EXISTS "Users can view own goals" ON public.user_goals;
CREATE POLICY "Users can view own goals"
  ON public.user_goals FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own goals" ON public.user_goals;
CREATE POLICY "Users can insert own goals"
  ON public.user_goals FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own goals" ON public.user_goals;
CREATE POLICY "Users can update own goals"
  ON public.user_goals FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own goals" ON public.user_goals;
CREATE POLICY "Users can delete own goals"
  ON public.user_goals FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 2. goal_milestones
CREATE TABLE IF NOT EXISTS public.goal_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.user_goals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 1000),
  due_date DATE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.goal_milestones IS 'Actionable milestones under a personal goal for GENIC Phase 8.';

CREATE INDEX IF NOT EXISTS idx_goal_milestones_goal
  ON public.goal_milestones (goal_id, sort_order ASC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_goal_milestones_user_due
  ON public.goal_milestones (user_id, status, due_date ASC NULLS LAST);

DROP TRIGGER IF EXISTS trg_goal_milestones_updated_at ON public.goal_milestones;
CREATE TRIGGER trg_goal_milestones_updated_at
  BEFORE UPDATE ON public.goal_milestones
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.goal_milestones ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.goal_milestones FROM anon;
REVOKE ALL ON public.goal_milestones FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goal_milestones TO authenticated;

DROP POLICY IF EXISTS "Users can view own goal milestones" ON public.goal_milestones;
CREATE POLICY "Users can view own goal milestones"
  ON public.goal_milestones FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own goal milestones" ON public.goal_milestones;
CREATE POLICY "Users can insert own goal milestones"
  ON public.goal_milestones FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.user_goals g
      WHERE g.id = goal_id AND g.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update own goal milestones" ON public.goal_milestones;
CREATE POLICY "Users can update own goal milestones"
  ON public.goal_milestones FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.user_goals g
      WHERE g.id = goal_id AND g.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own goal milestones" ON public.goal_milestones;
CREATE POLICY "Users can delete own goal milestones"
  ON public.goal_milestones FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 3. goal_links (optional links from personal goals to tasks, reminders, or savings goals)
CREATE TABLE IF NOT EXISTS public.goal_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.user_goals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('task', 'reminder', 'savings_goal')),
  entity_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (goal_id, entity_type, entity_id)
);

COMMENT ON TABLE public.goal_links IS 'Optional links connecting personal goals to tasks, reminders, or finance savings goals.';

CREATE INDEX IF NOT EXISTS idx_goal_links_user_goal
  ON public.goal_links (user_id, goal_id);

ALTER TABLE public.goal_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.goal_links FROM anon;
REVOKE ALL ON public.goal_links FROM public;
GRANT SELECT, INSERT, DELETE ON public.goal_links TO authenticated;

DROP POLICY IF EXISTS "Users can view own goal links" ON public.goal_links;
CREATE POLICY "Users can view own goal links"
  ON public.goal_links FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own goal links" ON public.goal_links;
CREATE POLICY "Users can insert own goal links"
  ON public.goal_links FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.user_goals g
      WHERE g.id = goal_id AND g.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own goal links" ON public.goal_links;
CREATE POLICY "Users can delete own goal links"
  ON public.goal_links FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 4. activity_preferences
CREATE TABLE IF NOT EXISTS public.activity_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  logging_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  retention_days INTEGER NOT NULL DEFAULT 90 CHECK (retention_days IN (7, 30, 90, 180, 365)),
  excluded_modules TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.activity_preferences IS 'Per-user activity history retention and module logging preferences for GENIC Phase 8.';

DROP TRIGGER IF EXISTS trg_activity_preferences_updated_at ON public.activity_preferences;
CREATE TRIGGER trg_activity_preferences_updated_at
  BEFORE UPDATE ON public.activity_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.activity_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.activity_preferences FROM anon;
REVOKE ALL ON public.activity_preferences FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_preferences TO authenticated;

DROP POLICY IF EXISTS "Users can view own activity preferences" ON public.activity_preferences;
CREATE POLICY "Users can view own activity preferences"
  ON public.activity_preferences FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own activity preferences" ON public.activity_preferences;
CREATE POLICY "Users can insert own activity preferences"
  ON public.activity_preferences FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own activity preferences" ON public.activity_preferences;
CREATE POLICY "Users can update own activity preferences"
  ON public.activity_preferences FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own activity preferences" ON public.activity_preferences;
CREATE POLICY "Users can delete own activity preferences"
  ON public.activity_preferences FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 5. user_activity_logs (append-only safe user timeline; no sensitive secrets/messages/balances)
CREATE TABLE IF NOT EXISTS public.user_activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  module TEXT NOT NULL CHECK (
    module IN (
      'assistant',
      'memory',
      'tasks',
      'calendar',
      'reminders',
      'notifications',
      'finance',
      'savings_goals',
      'music',
      'browser',
      'goals'
    )
  ),
  event_type TEXT NOT NULL CHECK (char_length(btrim(event_type)) BETWEEN 1 AND 80),
  description TEXT NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 400),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.user_activity_logs IS 'Privacy-filtered unified activity timeline for GENIC Phase 8.';

CREATE INDEX IF NOT EXISTS idx_user_activity_logs_user_created
  ON public.user_activity_logs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_activity_logs_user_module_created
  ON public.user_activity_logs (user_id, module, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_activity_logs_user_type_created
  ON public.user_activity_logs (user_id, event_type, created_at DESC);

ALTER TABLE public.user_activity_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_activity_logs FROM anon;
REVOKE ALL ON public.user_activity_logs FROM public;
GRANT SELECT, INSERT, DELETE ON public.user_activity_logs TO authenticated;

DROP POLICY IF EXISTS "Users can view own activity logs" ON public.user_activity_logs;
CREATE POLICY "Users can view own activity logs"
  ON public.user_activity_logs FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own activity logs" ON public.user_activity_logs;
CREATE POLICY "Users can insert own activity logs"
  ON public.user_activity_logs FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own activity logs" ON public.user_activity_logs;
CREATE POLICY "Users can delete own activity logs"
  ON public.user_activity_logs FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
