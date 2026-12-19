import { Router, type Response } from 'express';
import { createUserSupabaseClient } from '../lib/supabase.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import {
  createPlaylistSchema,
  updateMusicPreferencesSchema,
  updatePlaylistSchema,
  updateQueueSchema,
  uuidParamSchema,
  youtubeTrackMetadataSchema,
} from '../validation/musicSchema.ts';
import {
  appendTrackToUserQueue,
  ensureMusicPreferences,
  getMusicOverview,
  isMissingMusicTableError,
  recordRecentlyPlayed,
  replaceUserQueue,
} from '../services/musicService.ts';
import {
  extractYouTubeIdFromInput,
  isYouTubeSearchConfigured,
  resolveYouTubeVideoMetadata,
  searchYouTubeMusic,
  YouTubeApiError,
} from '../services/youtubeService.ts';

const router = Router();

function handleRouteError(res: Response, err: unknown, fallbackMessage: string): void {
  if (err instanceof YouTubeApiError) {
    res.status(err.status).json({ code: err.code, error: err.message });
    return;
  }
  if (err && typeof err === 'object' && isMissingMusicTableError(err as { code?: string })) {
    res.status(503).json({
      code: 'MIGRATION_REQUIRED',
      error: 'Music database tables are not created yet. Apply supabase/migrations/006_create_music_and_devices.sql.',
    });
    return;
  }
  console.error('[musicRoute]', fallbackMessage, err);
  res.status(500).json({ error: fallbackMessage });
}

// All /api/music/* routes require valid Supabase user authentication
router.use(requireAuth);

// Lightweight status endpoint (works even if migration 006 is pending)
router.get('/status', (_req: AuthenticatedRequest, res: Response) => {
  res.json({
    provider: 'youtube',
    youtubeSearchConfigured: isYouTubeSearchConfigured(),
    iframePlayerSupported: true,
  });
});

// ============================================================================
// OVERVIEW & PREFERENCES
// ============================================================================
router.get('/overview', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const overview = await getMusicOverview(userClient, req.authUser!.id);
    res.json(overview);
  } catch (err) {
    handleRouteError(res, err, 'Unable to load music workspace.');
  }
});

router.patch('/preferences', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = updateMusicPreferencesSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid music preferences.' });
    return;
  }

  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    await ensureMusicPreferences(userClient, req.authUser!.id);
    const { data, error } = await userClient
      .from('music_preferences')
      .update(parsed.data)
      .eq('user_id', req.authUser!.id)
      .select('*')
      .single();
    if (error) throw error;
    res.json({ preferences: data });
  } catch (err) {
    handleRouteError(res, err, 'Unable to update music preferences.');
  }
});

// ============================================================================
// YOUTUBE DATA API PROXY & URL RESOLVER
// ============================================================================
router.get('/youtube/search', async (req: AuthenticatedRequest, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    res.status(400).json({ error: 'Search query (q) is required.' });
    return;
  }

  try {
    const parsedUrl = extractYouTubeIdFromInput(q);
    if (parsedUrl.kind === 'video' && parsedUrl.id) {
      const video = await resolveYouTubeVideoMetadata(parsedUrl.id);
      res.json({ tracks: [video] });
      return;
    }

    const limitParam = Number(req.query.limit || 15);
    const results = await searchYouTubeMusic(q, Number.isFinite(limitParam) ? limitParam : 15);
    res.json(results);
  } catch (err) {
    handleRouteError(res, err, 'Unable to search YouTube.');
  }
});

router.post('/youtube/resolve', async (req: AuthenticatedRequest, res: Response) => {
  const input = typeof req.body?.input === 'string' ? req.body.input.trim() : '';
  const parsed = extractYouTubeIdFromInput(input);
  if (parsed.kind !== 'video' || !parsed.id) {
    res.status(400).json({
      error: 'Please enter a valid YouTube video URL (youtube.com/watch?v=... or youtu.be/...) or 11-character video ID.',
    });
    return;
  }
  try {
    const track = await resolveYouTubeVideoMetadata(parsed.id);
    res.json({ track });
  } catch (err) {
    handleRouteError(res, err, 'Unable to resolve YouTube video.');
  }
});

// ============================================================================
// PLAYLISTS, PERSISTENT QUEUE & RECENTLY PLAYED
// ============================================================================
router.post('/playlists', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = createPlaylistSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid playlist payload.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const { data, error } = await userClient
      .from('music_playlists')
      .insert({
        user_id: req.authUser!.id,
        name: parsed.data.name,
        description: parsed.data.description,
      })
      .select('*')
      .single();
    if (error) throw error;
    res.status(201).json({ playlist: { ...data, items: [] } });
  } catch (err) {
    handleRouteError(res, err, 'Unable to create playlist.');
  }
});

router.patch('/playlists/:id', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid playlist identifier.' });
    return;
  }
  const parsed = updatePlaylistSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid playlist update.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const { data, error } = await userClient
      .from('music_playlists')
      .update(parsed.data)
      .eq('id', idParsed.data)
      .eq('user_id', req.authUser!.id)
      .select('*')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'Playlist not found.' });
      return;
    }
    res.json({ playlist: data });
  } catch (err) {
    handleRouteError(res, err, 'Unable to update playlist.');
  }
});

router.delete('/playlists/:id', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid playlist identifier.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const { data, error } = await userClient
      .from('music_playlists')
      .delete()
      .eq('id', idParsed.data)
      .eq('user_id', req.authUser!.id)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      res.status(404).json({ error: 'Playlist not found.' });
      return;
    }
    res.json({ deletedId: data.id });
  } catch (err) {
    handleRouteError(res, err, 'Unable to delete playlist.');
  }
});

router.post('/playlists/:id/items', async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params.id);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid playlist identifier.' });
    return;
  }
  const parsed = youtubeTrackMetadataSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid video payload.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const { data: existingItems, error: countErr } = await userClient
      .from('music_playlist_items')
      .select('position')
      .eq('playlist_id', idParsed.data)
      .eq('user_id', req.authUser!.id)
      .order('position', { ascending: false })
      .limit(1);
    if (countErr) throw countErr;

    const nextPos = ((existingItems?.[0] as { position?: number } | undefined)?.position ?? -1) + 1;
    const { data, error } = await userClient
      .from('music_playlist_items')
      .insert({
        user_id: req.authUser!.id,
        playlist_id: idParsed.data,
        provider: 'youtube',
        video_id: parsed.data.video_id,
        url: parsed.data.url,
        title: parsed.data.title,
        channel_title: parsed.data.channel_title,
        thumbnail_url: parsed.data.thumbnail_url || null,
        duration_ms: parsed.data.duration_ms ?? null,
        position: nextPos,
      })
      .select('*')
      .single();
    if (error) throw error;
    res.status(201).json({ item: data });
  } catch (err) {
    handleRouteError(res, err, 'Unable to add video to playlist.');
  }
});

router.delete('/playlists/:playlistId/items/:itemId', async (req: AuthenticatedRequest, res: Response) => {
  const playlistParsed = uuidParamSchema.safeParse(req.params.playlistId);
  const itemParsed = uuidParamSchema.safeParse(req.params.itemId);
  if (!playlistParsed.success || !itemParsed.success) {
    res.status(400).json({ error: 'Invalid identifier.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const { error } = await userClient
      .from('music_playlist_items')
      .delete()
      .eq('id', itemParsed.data)
      .eq('playlist_id', playlistParsed.data)
      .eq('user_id', req.authUser!.id);
    if (error) throw error;
    res.json({ deletedId: itemParsed.data });
  } catch (err) {
    handleRouteError(res, err, 'Unable to remove video from playlist.');
  }
});

router.put('/queue', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = updateQueueSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid queue payload.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const queue = await replaceUserQueue(
      userClient,
      req.authUser!.id,
      parsed.data.items,
      parsed.data.current_index
    );
    res.json({ queue });
  } catch (err) {
    handleRouteError(res, err, 'Unable to update playback queue.');
  }
});

router.post('/queue/append', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = youtubeTrackMetadataSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid queue item.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const queue = await appendTrackToUserQueue(userClient, req.authUser!.id, parsed.data);
    res.json({ queue });
  } catch (err) {
    handleRouteError(res, err, 'Unable to add video to queue.');
  }
});

router.post('/recent', async (req: AuthenticatedRequest, res: Response) => {
  const parsed = youtubeTrackMetadataSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid track payload.' });
    return;
  }
  try {
    const userClient = createUserSupabaseClient(req.accessToken!);
    const recent = await recordRecentlyPlayed(userClient, req.authUser!.id, parsed.data);
    res.json({ recent });
  } catch (err) {
    handleRouteError(res, err, 'Unable to record recently played video.');
  }
});

export default router;
