import type {
  MusicOverviewResponse,
  MusicPlaylist,
  MusicPreferences,
  MusicStatusResponse,
  YouTubeTrack,
} from '../types/music';

export class MusicApiClientError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parseMusicResponse<T>(
  response: Response,
  fallbackMessage: string
): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!response.ok) {
    throw new MusicApiClientError(
      response.status,
      body.error || fallbackMessage,
      body.code
    );
  }
  return body;
}

export async function fetchMusicStatus(
  accessToken: string
): Promise<MusicStatusResponse> {
  const resp = await fetch('/api/music/status', {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseMusicResponse<MusicStatusResponse>(
    resp,
    'Unable to check YouTube Music configuration.'
  );
}

export async function fetchMusicOverview(
  accessToken: string
): Promise<MusicOverviewResponse> {
  const resp = await fetch('/api/music/overview', {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseMusicResponse<MusicOverviewResponse>(
    resp,
    'Unable to load music workspace.'
  );
}

export async function updateMusicPreferences(
  accessToken: string,
  patch: Partial<Omit<MusicPreferences, 'user_id'>>
): Promise<MusicPreferences> {
  const resp = await fetch('/api/music/preferences', {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseMusicResponse<{ preferences: MusicPreferences }>(
    resp,
    'Unable to save music preferences.'
  );
  return data.preferences;
}

export async function searchYouTubeCatalog(
  accessToken: string,
  query: string,
  limit = 15
): Promise<{ tracks: YouTubeTrack[] }> {
  const resp = await fetch(
    `/api/music/youtube/search?q=${encodeURIComponent(query)}&limit=${limit}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  return parseMusicResponse<{ tracks: YouTubeTrack[] }>(
    resp,
    'Unable to search YouTube.'
  );
}

export async function resolveYouTubeInput(
  accessToken: string,
  input: string
): Promise<YouTubeTrack> {
  const resp = await fetch('/api/music/youtube/resolve', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ input }),
  });
  const data = await parseMusicResponse<{ track: YouTubeTrack }>(
    resp,
    'Unable to resolve YouTube video URL.'
  );
  return data.track;
}

export async function createMusicPlaylist(
  accessToken: string,
  payload: { name: string; description?: string }
): Promise<MusicPlaylist> {
  const resp = await fetch('/api/music/playlists', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await parseMusicResponse<{ playlist: MusicPlaylist }>(
    resp,
    'Unable to create playlist.'
  );
  return data.playlist;
}

export async function updateMusicPlaylist(
  accessToken: string,
  playlistId: string,
  patch: { name?: string; description?: string }
): Promise<MusicPlaylist> {
  const resp = await fetch(`/api/music/playlists/${encodeURIComponent(playlistId)}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(patch),
  });
  const data = await parseMusicResponse<{ playlist: MusicPlaylist }>(
    resp,
    'Unable to update playlist.'
  );
  return data.playlist;
}

export async function deleteMusicPlaylist(
  accessToken: string,
  playlistId: string
): Promise<void> {
  const resp = await fetch(`/api/music/playlists/${encodeURIComponent(playlistId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await parseMusicResponse<{ deletedId: string }>(
    resp,
    'Unable to delete playlist.'
  );
}

export async function addTrackToPlaylist(
  accessToken: string,
  playlistId: string,
  track: YouTubeTrack
): Promise<YouTubeTrack> {
  const resp = await fetch(
    `/api/music/playlists/${encodeURIComponent(playlistId)}/items`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        video_id: track.video_id,
        url: track.url,
        title: track.title,
        channel_title: track.channel_title || 'YouTube',
        thumbnail_url: track.thumbnail_url || null,
        duration_ms: track.duration_ms ?? null,
      }),
    }
  );
  const data = await parseMusicResponse<{ item: YouTubeTrack }>(
    resp,
    'Unable to add video to playlist.'
  );
  return data.item;
}

export async function removeTrackFromPlaylist(
  accessToken: string,
  playlistId: string,
  itemId: string
): Promise<void> {
  const resp = await fetch(
    `/api/music/playlists/${encodeURIComponent(playlistId)}/items/${encodeURIComponent(itemId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  await parseMusicResponse<{ deletedId: string }>(
    resp,
    'Unable to remove video from playlist.'
  );
}

export async function persistMusicQueue(
  accessToken: string,
  items: YouTubeTrack[],
  currentIndex: number
): Promise<YouTubeTrack[]> {
  const resp = await fetch('/api/music/queue', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      items: items.map((t) => ({
        video_id: t.video_id,
        url: t.url,
        title: t.title,
        channel_title: t.channel_title || 'YouTube',
        thumbnail_url: t.thumbnail_url || null,
        duration_ms: t.duration_ms ?? null,
      })),
      current_index: currentIndex,
    }),
  });
  const data = await parseMusicResponse<{ queue: YouTubeTrack[] }>(
    resp,
    'Unable to save playback queue.'
  );
  return data.queue;
}

export async function appendMusicQueueTrack(
  accessToken: string,
  track: YouTubeTrack
): Promise<YouTubeTrack[]> {
  const resp = await fetch('/api/music/queue/append', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      video_id: track.video_id,
      url: track.url,
      title: track.title,
      channel_title: track.channel_title || 'YouTube',
      thumbnail_url: track.thumbnail_url || null,
      duration_ms: track.duration_ms ?? null,
    }),
  });
  const data = await parseMusicResponse<{ queue: YouTubeTrack[] }>(
    resp,
    'Unable to append video to queue.'
  );
  return data.queue;
}

export async function recordRecentMusicTrack(
  accessToken: string,
  track: YouTubeTrack
): Promise<YouTubeTrack[]> {
  const resp = await fetch('/api/music/recent', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      video_id: track.video_id,
      url: track.url,
      title: track.title,
      channel_title: track.channel_title || 'YouTube',
      thumbnail_url: track.thumbnail_url || null,
      duration_ms: track.duration_ms ?? null,
    }),
  });
  const data = await parseMusicResponse<{ recent: YouTubeTrack[] }>(
    resp,
    'Unable to record recently played video.'
  );
  return data.recent;
}
