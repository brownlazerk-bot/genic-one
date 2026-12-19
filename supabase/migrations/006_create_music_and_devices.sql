-- GENIC Phase 6 Migration (YouTube-Only): Music Preferences, Playlists, Queue & Recently Played Metadata
-- Execute this migration in your Supabase SQL Editor.
-- Note: Only YouTube video metadata references are stored. No audio/video files or OAuth tokens are stored.

-- 1. music_preferences
CREATE TABLE IF NOT EXISTS public.music_preferences (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  default_volume INTEGER NOT NULL DEFAULT 80 CHECK (default_volume BETWEEN 0 AND 100),
  autoplay_queue BOOLEAN NOT NULL DEFAULT TRUE,
  media_session_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  show_mini_player BOOLEAN NOT NULL DEFAULT TRUE,
  show_video_by_default BOOLEAN NOT NULL DEFAULT FALSE,
  voice_commands_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.music_preferences IS 'Private per-user YouTube music playback and browser device preferences for GENIC Phase 6.';

DROP TRIGGER IF EXISTS trg_music_preferences_updated_at ON public.music_preferences;
CREATE TRIGGER trg_music_preferences_updated_at
  BEFORE UPDATE ON public.music_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.music_preferences ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.music_preferences FROM anon;
REVOKE ALL ON public.music_preferences FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.music_preferences TO authenticated;

DROP POLICY IF EXISTS "Users can view own music preferences" ON public.music_preferences;
CREATE POLICY "Users can view own music preferences"
  ON public.music_preferences
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own music preferences" ON public.music_preferences;
CREATE POLICY "Users can insert own music preferences"
  ON public.music_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own music preferences" ON public.music_preferences;
CREATE POLICY "Users can update own music preferences"
  ON public.music_preferences
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own music preferences" ON public.music_preferences;
CREATE POLICY "Users can delete own music preferences"
  ON public.music_preferences
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 2. music_playlists (user-curated YouTube metadata playlists; NO audio/video files)
CREATE TABLE IF NOT EXISTS public.music_playlists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.music_playlists IS 'User-owned GENIC playlists storing YouTube video metadata references only.';

CREATE INDEX IF NOT EXISTS idx_music_playlists_user
  ON public.music_playlists (user_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_music_playlists_updated_at ON public.music_playlists;
CREATE TRIGGER trg_music_playlists_updated_at
  BEFORE UPDATE ON public.music_playlists
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.music_playlists ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.music_playlists FROM anon;
REVOKE ALL ON public.music_playlists FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.music_playlists TO authenticated;

DROP POLICY IF EXISTS "Users can view own music playlists" ON public.music_playlists;
CREATE POLICY "Users can view own music playlists"
  ON public.music_playlists
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own music playlists" ON public.music_playlists;
CREATE POLICY "Users can insert own music playlists"
  ON public.music_playlists
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own music playlists" ON public.music_playlists;
CREATE POLICY "Users can update own music playlists"
  ON public.music_playlists
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own music playlists" ON public.music_playlists;
CREATE POLICY "Users can delete own music playlists"
  ON public.music_playlists
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 3. music_playlist_items
CREATE TABLE IF NOT EXISTS public.music_playlist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  playlist_id UUID NOT NULL REFERENCES public.music_playlists(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'youtube' CHECK (provider = 'youtube'),
  video_id TEXT NOT NULL CHECK (char_length(btrim(video_id)) BETWEEN 1 AND 64),
  url TEXT NOT NULL CHECK (char_length(btrim(url)) BETWEEN 1 AND 500),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  channel_title TEXT NOT NULL DEFAULT '' CHECK (char_length(channel_title) <= 240),
  thumbnail_url TEXT,
  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
  position INTEGER NOT NULL DEFAULT 0 CHECK (position >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.music_playlist_items IS 'YouTube video metadata references saved to user playlists.';

CREATE INDEX IF NOT EXISTS idx_music_playlist_items_playlist_pos
  ON public.music_playlist_items (playlist_id, position ASC, created_at ASC);

ALTER TABLE public.music_playlist_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.music_playlist_items FROM anon;
REVOKE ALL ON public.music_playlist_items FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.music_playlist_items TO authenticated;

DROP POLICY IF EXISTS "Users can view own playlist items" ON public.music_playlist_items;
CREATE POLICY "Users can view own playlist items"
  ON public.music_playlist_items
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own playlist items" ON public.music_playlist_items;
CREATE POLICY "Users can insert own playlist items"
  ON public.music_playlist_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.music_playlists p
      WHERE p.id = playlist_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update own playlist items" ON public.music_playlist_items;
CREATE POLICY "Users can update own playlist items"
  ON public.music_playlist_items
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1 FROM public.music_playlists p
      WHERE p.id = playlist_id AND p.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can delete own playlist items" ON public.music_playlist_items;
CREATE POLICY "Users can delete own playlist items"
  ON public.music_playlist_items
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 4. music_queue_items (persistent playback queue metadata per user)
CREATE TABLE IF NOT EXISTS public.music_queue_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'youtube' CHECK (provider = 'youtube'),
  video_id TEXT NOT NULL CHECK (char_length(btrim(video_id)) BETWEEN 1 AND 64),
  url TEXT NOT NULL CHECK (char_length(btrim(url)) BETWEEN 1 AND 500),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  channel_title TEXT NOT NULL DEFAULT '' CHECK (char_length(channel_title) <= 240),
  thumbnail_url TEXT,
  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  is_current BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.music_queue_items IS 'Persistent per-user YouTube playback queue metadata references for GENIC Phase 6.';

CREATE INDEX IF NOT EXISTS idx_music_queue_items_user_order
  ON public.music_queue_items (user_id, sort_order ASC, created_at ASC);

DROP TRIGGER IF EXISTS trg_music_queue_items_updated_at ON public.music_queue_items;
CREATE TRIGGER trg_music_queue_items_updated_at
  BEFORE UPDATE ON public.music_queue_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.music_queue_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.music_queue_items FROM anon;
REVOKE ALL ON public.music_queue_items FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.music_queue_items TO authenticated;

DROP POLICY IF EXISTS "Users can view own music queue" ON public.music_queue_items;
CREATE POLICY "Users can view own music queue"
  ON public.music_queue_items
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own music queue" ON public.music_queue_items;
CREATE POLICY "Users can insert own music queue"
  ON public.music_queue_items
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own music queue" ON public.music_queue_items;
CREATE POLICY "Users can update own music queue"
  ON public.music_queue_items
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own music queue" ON public.music_queue_items;
CREATE POLICY "Users can delete own music queue"
  ON public.music_queue_items
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- 5. music_recent_items (recently played YouTube metadata references per user)
CREATE TABLE IF NOT EXISTS public.music_recent_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  video_id TEXT NOT NULL CHECK (char_length(btrim(video_id)) BETWEEN 1 AND 64),
  url TEXT NOT NULL CHECK (char_length(btrim(url)) BETWEEN 1 AND 500),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  channel_title TEXT NOT NULL DEFAULT '' CHECK (char_length(channel_title) <= 240),
  thumbnail_url TEXT,
  duration_ms INTEGER CHECK (duration_ms IS NULL OR duration_ms >= 0),
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, video_id)
);

COMMENT ON TABLE public.music_recent_items IS 'Recently played YouTube video metadata references per user (no media files stored).';

CREATE INDEX IF NOT EXISTS idx_music_recent_items_user_played
  ON public.music_recent_items (user_id, played_at DESC);

ALTER TABLE public.music_recent_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.music_recent_items FROM anon;
REVOKE ALL ON public.music_recent_items FROM public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.music_recent_items TO authenticated;

DROP POLICY IF EXISTS "Users can view own recent music" ON public.music_recent_items;
CREATE POLICY "Users can view own recent music"
  ON public.music_recent_items
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own recent music" ON public.music_recent_items;
CREATE POLICY "Users can insert own recent music"
  ON public.music_recent_items
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own recent music" ON public.music_recent_items;
CREATE POLICY "Users can update own recent music"
  ON public.music_recent_items
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own recent music" ON public.music_recent_items;
CREATE POLICY "Users can delete own recent music"
  ON public.music_recent_items
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);
