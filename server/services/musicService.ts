import type { SupabaseClient } from '@supabase/supabase-js';
import { isYouTubeSearchConfigured } from './youtubeService.ts';

export interface MusicPreferencesRecord {
  user_id: string;
  default_volume: number;
  autoplay_queue: boolean;
  media_session_enabled: boolean;
  show_mini_player: boolean;
  show_video_by_default: boolean;
  voice_commands_enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface YouTubeTrackRecord {
  id: string;
  user_id: string;
  playlist_id?: string;
  provider: 'youtube';
  video_id: string;
  url: string;
  title: string;
  channel_title: string;
  thumbnail_url: string | null;
  duration_ms: number | null;
  position?: number;
  sort_order?: number;
  is_current?: boolean;
  played_at?: string;
  created_at?: string;
}

export interface MusicPlaylistRecord {
  id: string;
  user_id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  items?: YouTubeTrackRecord[];
}

export function isMissingMusicTableError(error: { code?: string } | null): boolean {
  return Boolean(error && (error.code === 'PGRST205' || error.code === '42P01'));
}

export async function ensureMusicPreferences(
  userClient: SupabaseClient,
  userId: string
): Promise<MusicPreferencesRecord> {
  const { data: existing, error: selErr } = await userClient
    .from('music_preferences')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (selErr) throw selErr;
  if (existing) return existing as MusicPreferencesRecord;

  const { data: inserted, error: insErr } = await userClient
    .from('music_preferences')
    .insert({ user_id: userId })
    .select('*')
    .single();

  if (insErr) throw insErr;
  return inserted as MusicPreferencesRecord;
}

export async function getMusicOverview(
  userClient: SupabaseClient,
  userId: string
): Promise<{
  youtubeSearchConfigured: boolean;
  preferences: MusicPreferencesRecord;
  playlists: MusicPlaylistRecord[];
  queue: YouTubeTrackRecord[];
  recent: YouTubeTrackRecord[];
}> {
  const [preferences, playlistsRes, itemsRes, queueRes, recentRes] = await Promise.all([
    ensureMusicPreferences(userClient, userId),
    userClient
      .from('music_playlists')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    userClient
      .from('music_playlist_items')
      .select('*')
      .eq('user_id', userId)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true }),
    userClient
      .from('music_queue_items')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
    userClient
      .from('music_recent_items')
      .select('*')
      .eq('user_id', userId)
      .order('played_at', { ascending: false })
      .limit(20),
  ]);

  if (playlistsRes.error) throw playlistsRes.error;
  if (itemsRes.error) throw itemsRes.error;
  if (queueRes.error) throw queueRes.error;
  if (recentRes.error) throw recentRes.error;

  const allItems = (itemsRes.data || []) as YouTubeTrackRecord[];
  const itemsByPlaylist = new Map<string, YouTubeTrackRecord[]>();
  for (const item of allItems) {
    if (!item.playlist_id) continue;
    const list = itemsByPlaylist.get(item.playlist_id) || [];
    list.push(item);
    itemsByPlaylist.set(item.playlist_id, list);
  }

  const playlists = ((playlistsRes.data || []) as MusicPlaylistRecord[]).map((pl) => ({
    ...pl,
    items: itemsByPlaylist.get(pl.id) || [],
  }));

  return {
    youtubeSearchConfigured: isYouTubeSearchConfigured(),
    preferences,
    playlists,
    queue: (queueRes.data || []) as YouTubeTrackRecord[],
    recent: ((recentRes.data || []) as Array<Omit<YouTubeTrackRecord, 'provider'>>).map(
      (item) => ({ ...item, provider: 'youtube' as const })
    ),
  };
}

export interface QueueInputTrack {
  video_id: string;
  url: string;
  title: string;
  channel_title?: string;
  thumbnail_url?: string | null;
  duration_ms?: number | null;
}

export async function listUserPlaylistsWithItems(
  userClient: SupabaseClient,
  userId: string
): Promise<MusicPlaylistRecord[]> {
  const [playlistsRes, itemsRes] = await Promise.all([
    userClient
      .from('music_playlists')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    userClient
      .from('music_playlist_items')
      .select('*')
      .eq('user_id', userId)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);
  if (playlistsRes.error) throw playlistsRes.error;
  if (itemsRes.error) throw itemsRes.error;

  const itemsByPlaylist = new Map<string, YouTubeTrackRecord[]>();
  for (const item of (itemsRes.data || []) as YouTubeTrackRecord[]) {
    if (!item.playlist_id) continue;
    const list = itemsByPlaylist.get(item.playlist_id) || [];
    list.push(item);
    itemsByPlaylist.set(item.playlist_id, list);
  }

  return ((playlistsRes.data || []) as MusicPlaylistRecord[]).map((pl) => ({
    ...pl,
    items: itemsByPlaylist.get(pl.id) || [],
  }));
}

export async function findUserPlaylist(
  userClient: SupabaseClient,
  userId: string,
  lookup: { playlistId?: string; playlistName?: string }
): Promise<{ playlist: MusicPlaylistRecord | null; available: MusicPlaylistRecord[] }> {
  const playlists = await listUserPlaylistsWithItems(userClient, userId);

  if (lookup.playlistId) {
    const byId = playlists.find((p) => p.id === lookup.playlistId) || null;
    if (byId) return { playlist: byId, available: playlists };
  }

  const rawName = (lookup.playlistName || '').trim().toLowerCase();
  if (rawName) {
    const exact = playlists.find((p) => p.name.trim().toLowerCase() === rawName);
    if (exact) return { playlist: exact, available: playlists };

    const normalized = rawName.replace(/\bplaylist\b/g, '').trim();
    const partial = playlists.find((p) => {
      const target = p.name.trim().toLowerCase();
      return (
        (normalized && target.includes(normalized)) ||
        (normalized && normalized.includes(target)) ||
        target.includes(rawName) ||
        (rawName.includes('favorite') && (target.includes('favorite') || target.includes('favourite'))) ||
        (rawName.includes('favourite') && (target.includes('favorite') || target.includes('favourite')))
      );
    });
    if (partial) return { playlist: partial, available: playlists };
  }

  return { playlist: null, available: playlists };
}

export async function createUserPlaylist(
  userClient: SupabaseClient,
  userId: string,
  input: { name: string; description?: string }
): Promise<MusicPlaylistRecord> {
  const cleanName = input.name.trim().slice(0, 120);
  const cleanDesc = (input.description || '').trim().slice(0, 500);
  if (!cleanName) {
    throw new Error('Playlist name is required.');
  }

  const { data, error } = await userClient
    .from('music_playlists')
    .insert({
      user_id: userId,
      name: cleanName,
      description: cleanDesc,
    })
    .select('*')
    .single();
  if (error) throw error;

  return { ...(data as MusicPlaylistRecord), items: [] };
}

export async function renameUserPlaylist(
  userClient: SupabaseClient,
  userId: string,
  playlistId: string,
  patch: { name?: string; description?: string }
): Promise<MusicPlaylistRecord | null> {
  const updateBody: { name?: string; description?: string } = {};
  if (typeof patch.name === 'string' && patch.name.trim()) {
    updateBody.name = patch.name.trim().slice(0, 120);
  }
  if (typeof patch.description === 'string') {
    updateBody.description = patch.description.trim().slice(0, 500);
  }
  if (Object.keys(updateBody).length === 0) {
    throw new Error('At least one playlist field to update is required.');
  }

  const { data, error } = await userClient
    .from('music_playlists')
    .update(updateBody)
    .eq('id', playlistId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();
  if (error) throw error;
  return (data as MusicPlaylistRecord) || null;
}

export async function deleteUserPlaylist(
  userClient: SupabaseClient,
  userId: string,
  playlistId: string
): Promise<boolean> {
  const { data, error } = await userClient
    .from('music_playlists')
    .delete()
    .eq('id', playlistId)
    .eq('user_id', userId)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  return Boolean(data?.id);
}

export async function addTracksToUserPlaylist(
  userClient: SupabaseClient,
  userId: string,
  playlistId: string,
  tracks: QueueInputTrack[]
): Promise<{ added: YouTubeTrackRecord[]; skippedDuplicates: number }> {
  if (tracks.length === 0) {
    return { added: [], skippedDuplicates: 0 };
  }

  // Verify playlist ownership explicitly before inserting
  const { data: ownedPlaylist, error: ownerErr } = await userClient
    .from('music_playlists')
    .select('id')
    .eq('id', playlistId)
    .eq('user_id', userId)
    .maybeSingle();
  if (ownerErr) throw ownerErr;
  if (!ownedPlaylist) {
    throw new Error('Playlist not found.');
  }

  const { data: existingItems, error: existingErr } = await userClient
    .from('music_playlist_items')
    .select('video_id, position')
    .eq('playlist_id', playlistId)
    .eq('user_id', userId)
    .order('position', { ascending: false });
  if (existingErr) throw existingErr;

  const existingRows = (existingItems || []) as Array<{ video_id: string; position: number }>;
  const seenIds = new Set(existingRows.map((r) => r.video_id));
  let nextPos = (existingRows[0]?.position ?? -1) + 1;

  const rowsToInsert: Array<Record<string, unknown>> = [];
  let skippedDuplicates = 0;

  for (const track of tracks) {
    if (seenIds.has(track.video_id)) {
      skippedDuplicates += 1;
      continue;
    }
    seenIds.add(track.video_id);
    rowsToInsert.push({
      user_id: userId,
      playlist_id: playlistId,
      provider: 'youtube',
      video_id: track.video_id,
      url: track.url,
      title: track.title.trim().slice(0, 300),
      channel_title: (track.channel_title || 'YouTube').trim().slice(0, 240),
      thumbnail_url: track.thumbnail_url || null,
      duration_ms: typeof track.duration_ms === 'number' ? track.duration_ms : null,
      position: nextPos,
    });
    nextPos += 1;
  }

  if (rowsToInsert.length === 0) {
    return { added: [], skippedDuplicates };
  }

  const { data: inserted, error: insErr } = await userClient
    .from('music_playlist_items')
    .insert(rowsToInsert)
    .select('*');
  if (insErr) throw insErr;

  return {
    added: ((inserted || []) as YouTubeTrackRecord[]).sort(
      (a, b) => (a.position ?? 0) - (b.position ?? 0)
    ),
    skippedDuplicates,
  };
}

export async function removeTrackFromUserPlaylist(
  userClient: SupabaseClient,
  userId: string,
  playlistId: string,
  matcher: { itemId?: string; videoId?: string; titleQuery?: string }
): Promise<YouTubeTrackRecord | null> {
  const { data: items, error: selErr } = await userClient
    .from('music_playlist_items')
    .select('*')
    .eq('playlist_id', playlistId)
    .eq('user_id', userId)
    .order('position', { ascending: true });
  if (selErr) throw selErr;

  const list = (items || []) as YouTubeTrackRecord[];
  let target: YouTubeTrackRecord | undefined;

  if (matcher.itemId) {
    target = list.find((i) => i.id === matcher.itemId);
  }
  if (!target && matcher.videoId) {
    target = list.find((i) => i.video_id === matcher.videoId);
  }
  if (!target && matcher.titleQuery?.trim()) {
    const q = matcher.titleQuery.trim().toLowerCase();
    target =
      list.find((i) => i.title.toLowerCase().includes(q)) ||
      list.find((i) => i.channel_title.toLowerCase().includes(q));
  }

  if (!target) return null;

  const { error: delErr } = await userClient
    .from('music_playlist_items')
    .delete()
    .eq('id', target.id)
    .eq('playlist_id', playlistId)
    .eq('user_id', userId);
  if (delErr) throw delErr;

  return target;
}

export async function replaceUserQueue(
  userClient: SupabaseClient,
  userId: string,
  items: QueueInputTrack[],
  currentIndex = 0
): Promise<YouTubeTrackRecord[]> {
  const { error: delErr } = await userClient
    .from('music_queue_items')
    .delete()
    .eq('user_id', userId);
  if (delErr) throw delErr;

  if (items.length === 0) return [];

  const clampedCurrent =
    currentIndex >= 0 && currentIndex < items.length ? currentIndex : 0;

  const rows = items.map((item, idx) => ({
    user_id: userId,
    provider: 'youtube',
    video_id: item.video_id,
    url: item.url,
    title: item.title,
    channel_title: item.channel_title || 'YouTube',
    thumbnail_url: item.thumbnail_url || null,
    duration_ms: typeof item.duration_ms === 'number' ? item.duration_ms : null,
    sort_order: idx,
    is_current: idx === clampedCurrent,
  }));

  const { data: inserted, error: insErr } = await userClient
    .from('music_queue_items')
    .insert(rows)
    .select('*');
  if (insErr) throw insErr;

  return ((inserted || []) as YouTubeTrackRecord[]).sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
  );
}

export async function appendTrackToUserQueue(
  userClient: SupabaseClient,
  userId: string,
  track: QueueInputTrack
): Promise<YouTubeTrackRecord[]> {
  const { data: existing, error: selErr } = await userClient
    .from('music_queue_items')
    .select('*')
    .eq('user_id', userId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (selErr) throw selErr;

  const list = (existing || []) as YouTubeTrackRecord[];
  const nextOrder = list.length;
  const isFirst = list.length === 0;

  const { data: inserted, error: insErr } = await userClient
    .from('music_queue_items')
    .insert({
      user_id: userId,
      provider: 'youtube',
      video_id: track.video_id,
      url: track.url,
      title: track.title,
      channel_title: track.channel_title || 'YouTube',
      thumbnail_url: track.thumbnail_url || null,
      duration_ms: typeof track.duration_ms === 'number' ? track.duration_ms : null,
      sort_order: nextOrder,
      is_current: isFirst,
    })
    .select('*')
    .single();
  if (insErr) throw insErr;

  return [...list, inserted as YouTubeTrackRecord];
}

export async function recordRecentlyPlayed(
  userClient: SupabaseClient,
  userId: string,
  track: QueueInputTrack
): Promise<YouTubeTrackRecord[]> {
  const { error: upsertErr } = await userClient
    .from('music_recent_items')
    .upsert(
      {
        user_id: userId,
        video_id: track.video_id,
        url: track.url,
        title: track.title,
        channel_title: track.channel_title || 'YouTube',
        thumbnail_url: track.thumbnail_url || null,
        duration_ms: typeof track.duration_ms === 'number' ? track.duration_ms : null,
        played_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,video_id' }
    );
  if (upsertErr) throw upsertErr;

  const { data: rows, error: selErr } = await userClient
    .from('music_recent_items')
    .select('*')
    .eq('user_id', userId)
    .order('played_at', { ascending: false })
    .limit(20);
  if (selErr) throw selErr;

  return ((rows || []) as Array<Omit<YouTubeTrackRecord, 'provider'>>).map((item) => ({
    ...item,
    provider: 'youtube' as const,
  }));
}
