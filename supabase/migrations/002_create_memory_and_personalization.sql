-- GENIC Phase 2 Migration: Personal Memory & Personalization
-- Execute this migration in your Supabase SQL Editor.

-- 1. Extend user_profiles with personalization_preferences (reuses display_name and language)
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS personalization_preferences JSONB NOT NULL DEFAULT jsonb_build_object(
    'response_language', 'en',
    'response_style', 'balanced',
    'response_length', 'medium',
    'interests', '[]'::jsonb,
    'additional_preferences', ''
  );

-- 2. Create user_memories table strictly isolated per user
CREATE TABLE IF NOT EXISTS public.user_memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  content TEXT NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 2000),
  category TEXT NOT NULL CHECK (char_length(btrim(category)) BETWEEN 1 AND 80),
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'onboarding', 'settings', 'assistant_confirmed')),
  importance TEXT NOT NULL DEFAULT 'medium' CHECK (importance IN ('low', 'medium', 'high')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.user_memories IS 'Private per-user long-term memories with strict Row Level Security.';

CREATE INDEX IF NOT EXISTS idx_user_memories_user_active_updated
  ON public.user_memories (user_id, is_active, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_memories_user_category
  ON public.user_memories (user_id, category);

CREATE INDEX IF NOT EXISTS idx_user_memories_fts
  ON public.user_memories
  USING GIN (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(content, '') || ' ' || coalesce(category, '')));

DROP TRIGGER IF EXISTS trg_user_memories_updated_at ON public.user_memories;
CREATE TRIGGER trg_user_memories_updated_at
  BEFORE UPDATE ON public.user_memories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_memories ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_memories FROM anon;
REVOKE ALL ON public.user_memories FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_memories TO authenticated;

DROP POLICY IF EXISTS "Users can view own memories" ON public.user_memories;
CREATE POLICY "Users can view own memories"
  ON public.user_memories
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own memories" ON public.user_memories;
CREATE POLICY "Users can insert own memories"
  ON public.user_memories
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own memories" ON public.user_memories;
CREATE POLICY "Users can update own memories"
  ON public.user_memories
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own memories" ON public.user_memories;
CREATE POLICY "Users can delete own memories"
  ON public.user_memories
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 3. Create memory_preferences table strictly isolated per user
CREATE TABLE IF NOT EXISTS public.memory_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  memory_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  auto_save_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  require_confirmation BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.memory_preferences IS 'Per-user consent and privacy controls for GENIC Personal Memory.';

DROP TRIGGER IF EXISTS trg_memory_preferences_updated_at ON public.memory_preferences;
CREATE TRIGGER trg_memory_preferences_updated_at
  BEFORE UPDATE ON public.memory_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.memory_preferences ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.memory_preferences FROM anon;
REVOKE ALL ON public.memory_preferences FROM public;
GRANT SELECT, INSERT, UPDATE ON public.memory_preferences TO authenticated;

DROP POLICY IF EXISTS "Users can view own memory preferences" ON public.memory_preferences;
CREATE POLICY "Users can view own memory preferences"
  ON public.memory_preferences
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own memory preferences" ON public.memory_preferences;
CREATE POLICY "Users can insert own memory preferences"
  ON public.memory_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own memory preferences" ON public.memory_preferences;
CREATE POLICY "Users can update own memory preferences"
  ON public.memory_preferences
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 4. Update handle_new_user() so new registrations automatically initialize memory_preferences too
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  initial_name TEXT;
BEGIN
  initial_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'display_name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'GENIC User'
  );

  INSERT INTO public.user_profiles (
    id,
    display_name,
    language,
    theme,
    timezone,
    onboarding_completed
  )
  VALUES (
    NEW.id,
    initial_name,
    'en',
    'system',
    'Africa/Kigali',
    FALSE
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.memory_preferences (
    user_id,
    memory_enabled,
    auto_save_enabled,
    require_confirmation
  )
  VALUES (
    NEW.id,
    TRUE,
    FALSE,
    TRUE
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;
