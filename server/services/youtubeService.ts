import { getServerConfig } from '../config/env.ts';

const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

export interface YouTubeTrackSummary {
  provider: 'youtube';
  video_id: string;
  url: string;
  title: string;
  channel_title: string;
  thumbnail_url: string | null;
  duration_ms: number | null;
  embeddable: boolean;
  published_at?: string | null;
  region_restricted?: boolean;
}

export class YouTubeApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function isYouTubeSearchConfigured(): boolean {
  const { youtubeApiKey } = getServerConfig();
  return Boolean(youtubeApiKey && youtubeApiKey.trim().length > 0);
}

export function parseIso8601DurationToMs(isoDuration: string | undefined): number | null {
  if (!isoDuration) return null;
  const match = isoDuration.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return (hours * 3600 + minutes * 60 + seconds) * 1000;
}

export function extractYouTubeIdFromInput(rawInput: string): {
  kind: 'video' | 'playlist' | null;
  id: string | null;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) return { kind: null, id: null };

  // Direct 11-char video ID
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
    return { kind: 'video', id: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host.includes('youtu.be')) {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      if (/^[A-Za-z0-9_-]{11}$/.test(id)) {
        return { kind: 'video', id };
      }
    }
    if (host.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) {
        return { kind: 'video', id: v };
      }
      const list = parsed.searchParams.get('list');
      if (list && /^[A-Za-z0-9_-]{10,}$/.test(list)) {
        return { kind: 'playlist', id: list };
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx !== -1 && parts[embedIdx + 1] && /^[A-Za-z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return { kind: 'video', id: parts[embedIdx + 1] };
      }
    }
  } catch {
    // Not a URL
  }

  return { kind: null, id: null };
}

function mapYouTubeHttpError(
  status: number,
  data: { error?: { message?: string; errors?: Array<{ reason?: string }> } }
): YouTubeApiError {
  const reason = data.error?.errors?.[0]?.reason || '';
  const msg = data.error?.message || `YouTube Data API error (${status})`;
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
    return new YouTubeApiError(
      429,
      'YOUTUBE_QUOTA_EXCEEDED',
      'YouTube Data API daily quota has been reached. You can still load a direct YouTube video URL in the embedded player.'
    );
  }
  if (reason === 'keyInvalid' || reason === 'accessNotConfigured' || status === 403) {
    return new YouTubeApiError(
      status === 403 ? 403 : 400,
      'YOUTUBE_API_KEY_INVALID',
      'The configured YOUTUBE_API_KEY was rejected or YouTube Data API v3 is not enabled for this Google Cloud project.'
    );
  }
  return new YouTubeApiError(status, reason || 'YOUTUBE_API_ERROR', msg);
}

export async function searchYouTubeMusic(
  query: string,
  limit = 12
): Promise<{ tracks: YouTubeTrackSummary[] }> {
  const { youtubeApiKey } = getServerConfig();
  if (!youtubeApiKey) {
    throw new YouTubeApiError(
      503,
      'YOUTUBE_API_KEY_MISSING',
      'YouTube keyword search requires YOUTUBE_API_KEY on the backend server. You can still play any embeddable YouTube video directly by URL or Video ID.'
    );
  }

  const safeLimit = Math.min(20, Math.max(1, Math.round(limit)));
  const searchParams = new URLSearchParams({
    part: 'snippet',
    q: query,
    type: 'video',
    videoCategoryId: '10', // Music category
    videoEmbeddable: 'true',
    maxResults: String(safeLimit),
    key: youtubeApiKey,
  });

  let searchResp = await fetch(`${YOUTUBE_API_BASE}/search?${searchParams.toString()}`);
  let searchData = (await searchResp.json().catch(() => ({}))) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
      };
    }>;
    error?: { code?: number; message?: string; errors?: Array<{ reason?: string }> };
  };

  // Fallback without music category restriction if zero hits
  if (searchResp.ok && (!searchData.items || searchData.items.length === 0)) {
    searchParams.delete('videoCategoryId');
    searchResp = await fetch(`${YOUTUBE_API_BASE}/search?${searchParams.toString()}`);
    searchData = (await searchResp.json().catch(() => ({}))) as typeof searchData;
  }

  if (!searchResp.ok) {
    throw mapYouTubeHttpError(searchResp.status, searchData);
  }

  const rawItems = searchData.items || [];
  const videoIds = rawItems
    .map((item) => item.id?.videoId)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);

  if (videoIds.length === 0) {
    return { tracks: [] };
  }

  const detailParams = new URLSearchParams({
    part: 'snippet,contentDetails,status',
    id: videoIds.join(','),
    key: youtubeApiKey,
  });

  const detailResp = await fetch(`${YOUTUBE_API_BASE}/videos?${detailParams.toString()}`);
  const detailData = (await detailResp.json().catch(() => ({}))) as {
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
      };
      contentDetails?: {
        duration?: string;
        regionRestriction?: { blocked?: string[]; allowed?: string[] };
      };
      status?: {
        embeddable?: boolean;
        privacyStatus?: string;
        uploadStatus?: string;
      };
    }>;
  };

  const detailMap = new Map(
    (detailData.items || [])
      .filter((item): item is typeof item & { id: string } => typeof item.id === 'string')
      .map((item) => [item.id, item])
  );

  const tracks: YouTubeTrackSummary[] = [];
  for (const raw of rawItems) {
    const vid = raw.id?.videoId;
    if (!vid) continue;
    const detail = detailMap.get(vid);
    if (!detail && detailResp.ok) continue; // Video removed or unavailable

    const embeddable = detail?.status?.embeddable !== false;
    const isPublic = !detail?.status?.privacyStatus || detail.status.privacyStatus === 'public' || detail.status.privacyStatus === 'unlisted';
    const isProcessed = !detail?.status?.uploadStatus || detail.status.uploadStatus === 'processed';
    if (!embeddable || !isPublic || !isProcessed) continue;

    const snippet = detail?.snippet || raw.snippet;
    const thumbnail =
      snippet?.thumbnails?.high?.url ||
      snippet?.thumbnails?.medium?.url ||
      snippet?.thumbnails?.default?.url ||
      `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;

    const hasRegionRestriction = Boolean(
      detail?.contentDetails?.regionRestriction?.blocked?.length ||
        detail?.contentDetails?.regionRestriction?.allowed?.length
    );

    tracks.push({
      provider: 'youtube',
      video_id: vid,
      url: `https://www.youtube.com/watch?v=${vid}`,
      title: snippet?.title || 'YouTube Video',
      channel_title: snippet?.channelTitle || 'YouTube',
      thumbnail_url: thumbnail,
      duration_ms: parseIso8601DurationToMs(detail?.contentDetails?.duration),
      embeddable: true,
      published_at: snippet?.publishedAt || null,
      region_restricted: hasRegionRestriction,
    });
  }

  return { tracks };
}

export async function resolveYouTubeVideoMetadata(
  videoId: string
): Promise<YouTubeTrackSummary> {
  const { youtubeApiKey } = getServerConfig();
  if (!youtubeApiKey) {
    // Public YouTube oEmbed endpoint requires no API key and returns honest title/author/thumbnail
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
      `https://www.youtube.com/watch?v=${videoId}`
    )}&format=json`;
    const oembedResp = await fetch(oembedUrl);
    if (!oembedResp.ok) {
      throw new YouTubeApiError(
        404,
        'YOUTUBE_VIDEO_UNAVAILABLE',
        'This YouTube video could not be found, was removed, or its owner disabled embedded playback.'
      );
    }
    const oembed = (await oembedResp.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
    };
    return {
      provider: 'youtube',
      video_id: videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      title: oembed.title || `YouTube Video (${videoId})`,
      channel_title: oembed.author_name || 'YouTube',
      thumbnail_url: oembed.thumbnail_url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      duration_ms: null,
      embeddable: true,
      published_at: null,
      region_restricted: false,
    };
  }

  const params = new URLSearchParams({
    part: 'snippet,contentDetails,status',
    id: videoId,
    key: youtubeApiKey,
  });
  const resp = await fetch(`${YOUTUBE_API_BASE}/videos?${params.toString()}`);
  const data = (await resp.json().catch(() => ({}))) as {
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
      };
      contentDetails?: {
        duration?: string;
        regionRestriction?: { blocked?: string[]; allowed?: string[] };
      };
      status?: {
        embeddable?: boolean;
        privacyStatus?: string;
        uploadStatus?: string;
      };
    }>;
    error?: { code?: number; message?: string; errors?: Array<{ reason?: string }> };
  };

  if (!resp.ok) {
    throw mapYouTubeHttpError(resp.status, data);
  }

  const item = data.items?.[0];
  if (!item) {
    throw new YouTubeApiError(
      404,
      'YOUTUBE_VIDEO_NOT_FOUND',
      'YouTube video was not found or has been deleted/made private.'
    );
  }
  if (item.status?.privacyStatus === 'private') {
    throw new YouTubeApiError(
      403,
      'YOUTUBE_VIDEO_PRIVATE',
      'This YouTube video is private and cannot be played in GENIC.'
    );
  }
  if (item.status?.embeddable === false) {
    throw new YouTubeApiError(
      403,
      'YOUTUBE_NOT_EMBEDDABLE',
      'The video owner has disabled embedded playback for this YouTube video.'
    );
  }

  const hasRegionRestriction = Boolean(
    item.contentDetails?.regionRestriction?.blocked?.length ||
      item.contentDetails?.regionRestriction?.allowed?.length
  );

  return {
    provider: 'youtube',
    video_id: videoId,
    url: `https://www.youtube.com/watch?v=${videoId}`,
    title: item.snippet?.title || `YouTube Video (${videoId})`,
    channel_title: item.snippet?.channelTitle || 'YouTube',
    thumbnail_url:
      item.snippet?.thumbnails?.high?.url ||
      item.snippet?.thumbnails?.medium?.url ||
      item.snippet?.thumbnails?.default?.url ||
      `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    duration_ms: parseIso8601DurationToMs(item.contentDetails?.duration),
    embeddable: true,
    published_at: item.snippet?.publishedAt || null,
    region_restricted: hasRegionRestriction,
  };
}
