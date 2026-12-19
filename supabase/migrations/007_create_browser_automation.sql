-- GENIC Phase 7 Migration: Browser Automation & Computer Control
-- Execute this migration in your Supabase SQL Editor.
-- Security guarantees:
--   - NO browser passwords, cookies, session tokens, or unrestricted raw HTML are stored.
--   - Extension pairing codes and bearer tokens are stored strictly as SHA-256 hashes.
--   - Strict RLS ensures every user can only access their own connections, approvals, actions, and preferences.

-- 1. browser_preferences
CREATE TABLE IF NOT EXISTS public.browser_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  extension_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  allow_page_inspection BOOLEAN NOT NULL DEFAULT TRUE,
  allow_page_interaction BOOLEAN NOT NULL DEFAULT TRUE,
  require_approval_sensitive BOOLEAN NOT NULL DEFAULT TRUE,
  auto_approve_safe_navigation BOOLEAN NOT NULL DEFAULT TRUE,
  blocked_domains TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.browser_preferences IS 'Per-user browser automation permissions and privacy boundaries for GENIC Phase 7.';

DROP TRIGGER IF EXISTS trg_browser_preferences_updated_at ON public.browser_preferences;
CREATE TRIGGER trg_browser_preferences_updated_at
  BEFORE UPDATE ON public.browser_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.browser_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.browser_preferences FROM anon;
REVOKE ALL ON public.browser_preferences FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.browser_preferences TO authenticated;

DROP POLICY IF EXISTS "Users can view own browser preferences" ON public.browser_preferences;
CREATE POLICY "Users can view own browser preferences"
  ON public.browser_preferences FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own browser preferences" ON public.browser_preferences;
CREATE POLICY "Users can insert own browser preferences"
  ON public.browser_preferences FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own browser preferences" ON public.browser_preferences;
CREATE POLICY "Users can update own browser preferences"
  ON public.browser_preferences FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own browser preferences" ON public.browser_preferences;
CREATE POLICY "Users can delete own browser preferences"
  ON public.browser_preferences FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 2. browser_pairing_codes (short-lived 10-minute one-time codes hashed with SHA-256)
CREATE TABLE IF NOT EXISTS public.browser_pairing_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  device_label TEXT NOT NULL DEFAULT 'Chrome Desktop' CHECK (char_length(btrim(device_label)) BETWEEN 1 AND 80),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.browser_pairing_codes IS 'Short-lived one-time pairing codes (hashed) to link the GENIC Chrome Extension securely.';

CREATE INDEX IF NOT EXISTS idx_browser_pairing_codes_user
  ON public.browser_pairing_codes (user_id, expires_at DESC);

ALTER TABLE public.browser_pairing_codes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.browser_pairing_codes FROM anon;
REVOKE ALL ON public.browser_pairing_codes FROM public;
GRANT SELECT, INSERT, DELETE ON public.browser_pairing_codes TO authenticated;

DROP POLICY IF EXISTS "Users can view own browser pairing codes" ON public.browser_pairing_codes;
CREATE POLICY "Users can view own browser pairing codes"
  ON public.browser_pairing_codes FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own browser pairing codes" ON public.browser_pairing_codes;
CREATE POLICY "Users can insert own browser pairing codes"
  ON public.browser_pairing_codes FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own browser pairing codes" ON public.browser_pairing_codes;
CREATE POLICY "Users can delete own browser pairing codes"
  ON public.browser_pairing_codes FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 3. browser_connections (short-lived revocable extension tokens, SHA-256 hashed)
CREATE TABLE IF NOT EXISTS public.browser_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_label TEXT NOT NULL DEFAULT 'Chrome Desktop' CHECK (char_length(btrim(device_label)) BETWEEN 1 AND 80),
  browser_name TEXT NOT NULL DEFAULT 'Chrome' CHECK (char_length(browser_name) <= 60),
  browser_version TEXT NOT NULL DEFAULT '' CHECK (char_length(browser_version) <= 40),
  extension_version TEXT NOT NULL DEFAULT '' CHECK (char_length(extension_version) <= 30),
  token_hash TEXT NOT NULL UNIQUE,
  token_prefix TEXT NOT NULL DEFAULT '' CHECK (char_length(token_prefix) <= 20),
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'disconnected', 'revoked')),
  granted_permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  active_tab_json JSONB,
  open_tabs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_seen_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.browser_connections IS 'Active Chrome extension connections storing only SHA-256 token hashes and tab metadata summaries (never cookies or passwords).';

CREATE INDEX IF NOT EXISTS idx_browser_connections_user_status
  ON public.browser_connections (user_id, status, last_seen_at DESC);

DROP TRIGGER IF EXISTS trg_browser_connections_updated_at ON public.browser_connections;
CREATE TRIGGER trg_browser_connections_updated_at
  BEFORE UPDATE ON public.browser_connections
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.browser_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.browser_connections FROM anon;
REVOKE ALL ON public.browser_connections FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.browser_connections TO authenticated;

DROP POLICY IF EXISTS "Users can view own browser connections" ON public.browser_connections;
CREATE POLICY "Users can view own browser connections"
  ON public.browser_connections FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own browser connections" ON public.browser_connections;
CREATE POLICY "Users can insert own browser connections"
  ON public.browser_connections FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own browser connections" ON public.browser_connections;
CREATE POLICY "Users can update own browser connections"
  ON public.browser_connections FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own browser connections" ON public.browser_connections;
CREATE POLICY "Users can delete own browser connections"
  ON public.browser_connections FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 4. browser_actions (command queue, pending human approvals, and action history)
CREATE TABLE IF NOT EXISTS public.browser_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  connection_id UUID REFERENCES public.browser_connections(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL CHECK (char_length(btrim(action_type)) BETWEEN 1 AND 64),
  risk_level TEXT NOT NULL DEFAULT 'safe' CHECK (risk_level IN ('safe', 'sensitive')),
  requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (
    status IN (
      'pending_approval',
      'queued',
      'dispatched',
      'completed',
      'failed',
      'cancelled',
      'expired'
    )
  ),
  summary TEXT NOT NULL CHECK (char_length(btrim(summary)) BETWEEN 1 AND 300),
  target_url TEXT,
  target_title TEXT,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_json JSONB,
  error_message TEXT,
  approved_at TIMESTAMPTZ,
  executed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '15 minutes'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.browser_actions IS 'Browser command queue, human approval records, and execution audit history for GENIC Phase 7.';

CREATE INDEX IF NOT EXISTS idx_browser_actions_user_created
  ON public.browser_actions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_browser_actions_conn_status
  ON public.browser_actions (connection_id, status, created_at ASC);

DROP TRIGGER IF EXISTS trg_browser_actions_updated_at ON public.browser_actions;
CREATE TRIGGER trg_browser_actions_updated_at
  BEFORE UPDATE ON public.browser_actions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.browser_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.browser_actions FROM anon;
REVOKE ALL ON public.browser_actions FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.browser_actions TO authenticated;

DROP POLICY IF EXISTS "Users can view own browser actions" ON public.browser_actions;
CREATE POLICY "Users can view own browser actions"
  ON public.browser_actions FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own browser actions" ON public.browser_actions;
CREATE POLICY "Users can insert own browser actions"
  ON public.browser_actions FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own browser actions" ON public.browser_actions;
CREATE POLICY "Users can update own browser actions"
  ON public.browser_actions FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own browser actions" ON public.browser_actions;
CREATE POLICY "Users can delete own browser actions"
  ON public.browser_actions FOR DELETE TO authenticated
  USING (auth.uid() = user_id);
