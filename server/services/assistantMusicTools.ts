import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  MusicClientCommandPayload,
  MusicClientTrackPayload,
  ProductivityToolActionRecord,
} from './assistantProductivityTools.ts';
import {
  addTracksToUserPlaylist,
  appendTrackToUserQueue,
  createUserPlaylist,
  deleteUserPlaylist,
  ensureMusicPreferences,
  findUserPlaylist,
  getMusicOverview,
  isMissingMusicTableError,
  listUserPlaylistsWithItems,
  removeTrackFromUserPlaylist,
  renameUserPlaylist,
  replaceUserQueue,
} from './musicService.ts';
import {
  extractYouTubeIdFromInput,
  isYouTubeSearchConfigured,
  resolveYouTubeVideoMetadata,
  searchYouTubeMusic,
  YouTubeApiError,
  type YouTubeTrackSummary,
} from './youtubeService.ts';

export const MUSIC_TOOL_DECLARATIONS = [
  {
    type: 'function' as const,
    name: 'get_music_status',
    description:
      'Inspect YouTube Music availability (whether YOUTUBE_API_KEY search is configured), the user’s currently queued/active song, recent plays, saved playlists, and playback preferences.',
    parameters: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'search_youtube_music',
    description:
      'Search real embeddable YouTube music videos via YouTube Data API v3, or inspect a direct YouTube video URL/ID.',
    parameters: {
      type: 'object' as const,
      properties: {
        query: {
          type: 'string',
          description: 'Song title, artist name, mood/genre keywords, or direct YouTube URL/video ID.',
        },
        limit: {
          type: 'number',
          description: 'Maximum results to return (1 to 10, default 5).',
        },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'control_music_playback',
    description:
      'Dispatch real playback commands to GENIC’s embedded YouTube IFrame Player in the user’s browser: play (a song/artist/URL), pause, resume, next, previous, seek, or set_volume. Remember: browser player executes the command asynchronously, so never claim audio is audibly playing unless confirmed by the player.',
    parameters: {
      type: 'object' as const,
      properties: {
        action: {
          type: 'string',
          enum: ['play', 'pause', 'resume', 'next', 'previous', 'seek', 'set_volume'],
        },
        query: {
          type: 'string',
          description: 'Song title, artist, keyword query, or direct YouTube URL/ID when action=play.',
        },
        position_seconds: {
          type: 'number',
          description: 'Target seek position in seconds when action=seek.',
        },
        volume_percent: {
          type: 'number',
          description: 'Target player volume from 0 to 100 when action=set_volume.',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'add_to_music_queue',
    description:
      'Search YouTube for a song/artist (or resolve a direct YouTube URL) and add it to the user’s playback queue without interrupting the currently playing video.',
    parameters: {
      type: 'object' as const,
      properties: {
        query: {
          type: 'string',
          description: 'Song title, artist, or direct YouTube URL/ID to enqueue.',
        },
      },
      required: ['query'],
    },
  },
  {
    type: 'function' as const,
    name: 'list_music_playlists',
    description:
      'List all of the user’s saved GENIC YouTube playlists including their playlist IDs, track counts, song titles, video IDs, and recently played songs.',
    parameters: {
      type: 'object' as const,
      properties: {},
    },
  },
  {
    type: 'function' as const,
    name: 'create_music_playlist',
    description:
      'Create a REAL YouTube music playlist in GENIC’s database (music_playlists table) and optionally populate it immediately with real YouTube songs found by searching YouTube Data API v3 or resolving direct YouTube URLs/IDs. ALWAYS use this tool instead of personal memory whenever the user asks to create a playlist (even an empty playlist like "Create a playlist called My Favorites").',
    parameters: {
      type: 'object' as const,
      properties: {
        name: {
          type: 'string',
          description: 'Playlist title (e.g., "My Favorites", "Romantic Songs", "Popular Amapiano").',
        },
        description: {
          type: 'string',
          description: 'Optional short description of the playlist.',
        },
        search_query: {
          type: 'string',
          description: 'Optional single YouTube search query to populate the playlist (e.g., "romantic love songs" or "popular amapiano songs").',
        },
        track_count: {
          type: 'number',
          description: 'Number of songs to fetch when search_query is provided (1 to 15, default 5).',
        },
        song_queries: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of specific song titles, artists, or direct YouTube URLs/IDs to search and add (max 15).',
        },
      },
      required: ['name'],
    },
  },
  {
    type: 'function' as const,
    name: 'add_to_music_playlist',
    description:
      'Add one or more YouTube songs (by search query, song title, artist, or direct YouTube URL/ID) to an existing GENIC YouTube playlist. If the user says "this song" without naming it, pass query as the current/recent track title or video ID from get_music_status.',
    parameters: {
      type: 'object' as const,
      properties: {
        playlist_id: {
          type: 'string',
          description: 'UUID of the target playlist if known.',
        },
        playlist_name: {
          type: 'string',
          description: 'Name of the target playlist (e.g., "My Favorites" or "favorite").',
        },
        query: {
          type: 'string',
          description: 'Song title, artist, keyword query, or direct YouTube URL/ID to add.',
        },
        song_queries: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional list of multiple songs or YouTube URLs/IDs to add.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'remove_from_music_playlist',
    description:
      'Remove a song from a saved GENIC YouTube playlist by item ID, YouTube video ID, or song title/channel match.',
    parameters: {
      type: 'object' as const,
      properties: {
        playlist_id: {
          type: 'string',
          description: 'UUID of the playlist if known.',
        },
        playlist_name: {
          type: 'string',
          description: 'Name of the playlist.',
        },
        item_id: {
          type: 'string',
          description: 'Optional playlist item UUID.',
        },
        video_id: {
          type: 'string',
          description: 'Optional YouTube 11-char video ID.',
        },
        title_query: {
          type: 'string',
          description: 'Song title or channel name substring to match.',
        },
      },
    },
  },
  {
    type: 'function' as const,
    name: 'rename_music_playlist',
    description:
      'Rename or update the description of an existing GENIC YouTube playlist.',
    parameters: {
      type: 'object' as const,
      properties: {
        playlist_id: {
          type: 'string',
          description: 'UUID of the playlist if known.',
        },
        playlist_name: {
          type: 'string',
          description: 'Current name of the playlist.',
        },
        new_name: {
          type: 'string',
          description: 'New playlist title.',
        },
        new_description: {
          type: 'string',
          description: 'Optional updated description.',
        },
      },
      required: ['new_name'],
    },
  },
  {
    type: 'function' as const,
    name: 'delete_music_playlist',
    description:
      'Permanently delete a saved GENIC YouTube playlist. Ask the user for explicit confirmation first unless they already confirmed deleting that exact playlist, and only pass confirmed=true after confirmation.',
    parameters: {
      type: 'object' as const,
      properties: {
        playlist_id: {
          type: 'string',
          description: 'UUID of the playlist if known.',
        },
        playlist_name: {
          type: 'string',
          description: 'Name of the playlist to delete.',
        },
        confirmed: {
          type: 'boolean',
          description: 'Must be true only after the user explicitly confirmed deleting this playlist.',
        },
      },
    },
  },
];

export const MUSIC_TOOL_NAMES = new Set(MUSIC_TOOL_DECLARATIONS.map((t) => t.name));

function mapYouTubeError(err: unknown): { code: string; message: string } {
  if (err instanceof YouTubeApiError) {
    return { code: err.code, message: err.message };
  }
  if (err && typeof err === 'object' && 'message' in err) {
    const record = err as { code?: unknown; message?: unknown };
    return {
      code: typeof record.code === 'string' ? record.code : 'YOUTUBE_TOOL_ERROR',
      message: String(record.message),
    };
  }
  return { code: 'YOUTUBE_TOOL_ERROR', message: 'Unable to execute YouTube music command.' };
}

function toClientTrack(track: {
  video_id: string;
  url: string;
  title: string;
  channel_title: string;
  thumbnail_url: string | null;
  duration_ms: number | null;
}): MusicClientTrackPayload {
  return {
    provider: 'youtube',
    video_id: track.video_id,
    url: track.url,
    title: track.title,
    channel_title: track.channel_title,
    thumbnail_url: track.thumbnail_url,
    duration_ms: track.duration_ms,
  };
}

async function resolveTracksForQuery(query: string, limit = 5): Promise<YouTubeTrackSummary[]> {
  const parsed = extractYouTubeIdFromInput(query);
  if (parsed.kind === 'video' && parsed.id) {
    const single = await resolveYouTubeVideoMetadata(parsed.id);
    return [single];
  }
  const found = await searchYouTubeMusic(query, limit);
  return found.tracks;
}

export async function executeMusicToolCall(params: {
  name: string;
  args: Record<string, unknown>;
  userClient: SupabaseClient;
  userId: string;
}): Promise<{
  output: Record<string, unknown>;
  action?: ProductivityToolActionRecord;
}> {
  const { name, args, userClient, userId } = params;

  try {
    if (name === 'get_music_status') {
      const searchConfigured = isYouTubeSearchConfigured();
      try {
        const overview = await getMusicOverview(userClient, userId);
        const currentTrack =
          overview.queue.find((q) => q.is_current) || overview.queue[0] || null;
        return {
          output: {
            ok: true,
            provider: 'youtube',
            youtubeSearchConfigured: searchConfigured,
            embeddedPlayerAvailable: true,
            preferences: overview.preferences,
            savedPlaylistsCount: overview.playlists.length,
            playlists: overview.playlists.map((p) => ({
              id: p.id,
              name: p.name,
              trackCount: p.items?.length || 0,
            })),
            queueCount: overview.queue.length,
            currentQueueTrack: currentTrack,
            recentlyPlayed: overview.recent.slice(0, 5),
            note: 'Actual live play/pause state lives inside the user’s browser YouTube IFrame Player; report currentQueueTrack accurately as the queued/active item.',
          },
          action: {
            tool: 'get_music_status',
            summary: 'Checked YouTube Music status & queue',
            entityType: 'music',
          },
        };
      } catch (err) {
        if (err && typeof err === 'object' && isMissingMusicTableError(err as { code?: string })) {
          return {
            output: {
              ok: true,
              provider: 'youtube',
              youtubeSearchConfigured: searchConfigured,
              embeddedPlayerAvailable: true,
              migrationPending: true,
              note: 'Database tables for saved playlists/queue/preferences are not applied yet (migration 006), though direct YouTube playback works.',
            },
          };
        }
        throw err;
      }
    }

    if (name === 'search_youtube_music') {
      const query = typeof args.query === 'string' ? args.query.trim() : '';
      if (!query) {
        return { output: { ok: false, error: 'A search query or YouTube URL is required.' } };
      }
      const limit =
        typeof args.limit === 'number'
          ? Math.min(10, Math.max(1, Math.round(args.limit)))
          : 5;

      const tracks = await resolveTracksForQuery(query, limit);
      return {
        output: {
          ok: true,
          provider: 'youtube',
          count: tracks.length,
          tracks,
        },
        action: {
          tool: 'search_youtube_music',
          summary: `Searched YouTube for "${query}" (${tracks.length} result${tracks.length === 1 ? '' : 's'})`,
          entityType: 'music',
        },
      };
    }

    if (name === 'add_to_music_queue') {
      const query = typeof args.query === 'string' ? args.query.trim() : '';
      if (!query) {
        return { output: { ok: false, error: 'A song title, artist, or YouTube URL is required.' } };
      }

      const tracks = await resolveTracksForQuery(query, 3);
      if (tracks.length === 0) {
        return {
          output: {
            ok: false,
            code: 'NO_RESULTS',
            error: `No embeddable YouTube music videos found for "${query}".`,
          },
        };
      }

      const picked = tracks[0];
      let savedInDb = false;
      try {
        await appendTrackToUserQueue(userClient, userId, picked);
        savedInDb = true;
      } catch (err) {
        if (!(err && typeof err === 'object' && isMissingMusicTableError(err as { code?: string }))) {
          throw err;
        }
      }

      const cmd: MusicClientCommandPayload = {
        action: 'enqueue_track',
        provider: 'youtube',
        track: toClientTrack(picked),
      };

      return {
        output: {
          ok: true,
          provider: 'youtube',
          savedToDatabaseQueue: savedInDb,
          deliveredToBrowserPlayer: true,
          track: picked,
          note: 'Added to the queue and sent to the browser player.',
        },
        action: {
          tool: 'add_to_music_queue',
          summary: `Queued "${picked.title}"`,
          entityType: 'music',
          musicCommand: cmd,
        },
      };
    }

    if (name === 'control_music_playback') {
      const action = typeof args.action === 'string' ? args.action : '';
      const query = typeof args.query === 'string' ? args.query.trim() : '';

      if (action === 'play' && query) {
        const tracks = await resolveTracksForQuery(query, 5);
        if (tracks.length === 0) {
          return {
            output: {
              ok: false,
              code: 'NO_RESULTS',
              error: `No embeddable YouTube tracks found for "${query}".`,
            },
          };
        }

        let persistedQueue = false;
        try {
          await replaceUserQueue(userClient, userId, tracks, 0);
          persistedQueue = true;
        } catch (err) {
          if (!(err && typeof err === 'object' && isMissingMusicTableError(err as { code?: string }))) {
            throw err;
          }
        }

        const first = tracks[0];
        const cmd: MusicClientCommandPayload = {
          action: 'play_track',
          provider: 'youtube',
          track: toClientTrack(first),
          queue: tracks.map(toClientTrack),
        };

        return {
          output: {
            ok: true,
            provider: 'youtube',
            deliveredToBrowserPlayer: true,
            persistedQueue,
            playbackConfirmedByPlayer: false,
            track: first,
            queueLength: tracks.length,
            note: 'Command sent to GENIC’s embedded YouTube IFrame Player in the browser. Tell the user the video has been loaded/sent to the player and do NOT claim audio is already confirmed playing until the player starts (browser autoplay rules may require clicking Play).',
          },
          action: {
            tool: 'control_music_playback',
            summary: `Load "${first.title}" in YouTube player`,
            entityType: 'music',
            musicCommand: cmd,
          },
        };
      }

      const mappedClientAction: Record<string, MusicClientCommandPayload['action']> = {
        play: 'resume',
        resume: 'resume',
        pause: 'pause',
        next: 'next',
        previous: 'previous',
        seek: 'seek',
        set_volume: 'set_volume',
      };
      const cmdAction = mappedClientAction[action];
      if (!cmdAction) {
        return { output: { ok: false, error: `Unsupported playback action "${action}".` } };
      }

      const cmd: MusicClientCommandPayload = {
        action: cmdAction,
        provider: 'youtube',
        positionMs:
          cmdAction === 'seek'
            ? Math.max(0, Math.round(Number(args.position_seconds || 0) * 1000))
            : undefined,
        volumePercent:
          cmdAction === 'set_volume'
            ? Math.min(100, Math.max(0, Math.round(Number(args.volume_percent ?? 80))))
            : undefined,
      };

      if (cmdAction === 'set_volume' && typeof cmd.volumePercent === 'number') {
        try {
          await ensureMusicPreferences(userClient, userId);
          await userClient
            .from('music_preferences')
            .update({ default_volume: cmd.volumePercent })
            .eq('user_id', userId);
        } catch (err) {
          if (!(err && typeof err === 'object' && isMissingMusicTableError(err as { code?: string }))) {
            throw err;
          }
        }
      }

      const summaryMap: Record<string, string> = {
        resume: 'Sent resume command to YouTube player',
        pause: 'Sent pause command to YouTube player',
        next: 'Sent next video command to YouTube player',
        previous: 'Sent previous video command to YouTube player',
        seek: `Sent seek (${Math.round((cmd.positionMs || 0) / 1000)}s) command`,
        set_volume: `Sent volume (${cmd.volumePercent}%) command`,
      };

      return {
        output: {
          ok: true,
          provider: 'youtube',
          deliveredToBrowserPlayer: true,
          playbackConfirmedByPlayer: false,
          command: cmdAction,
          volumePercent: cmd.volumePercent,
          positionMs: cmd.positionMs,
          note: 'Command dispatched to the browser YouTube player. Mention that it was sent to the active GENIC YouTube player (do not pretend to control OS-wide volume or other apps).',
        },
        action: {
          tool: 'control_music_playback',
          summary: summaryMap[cmdAction] || `Sent "${cmdAction}" to YouTube player`,
          entityType: 'music',
          musicCommand: cmd,
        },
      };
    }

    if (name === 'list_music_playlists') {
      const overview = await getMusicOverview(userClient, userId);
      return {
        output: {
          ok: true,
          saved: true,
          provider: 'youtube',
          playlists: overview.playlists.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            trackCount: p.items?.length || 0,
            tracks: (p.items || []).slice(0, 25).map((item) => ({
              item_id: item.id,
              video_id: item.video_id,
              title: item.title,
              channel_title: item.channel_title,
              url: item.url,
            })),
          })),
          recentlyPlayed: overview.recent.slice(0, 10).map((r) => ({
            video_id: r.video_id,
            title: r.title,
            channel_title: r.channel_title,
            url: r.url,
          })),
        },
        action: {
          tool: 'list_music_playlists',
          summary: `Loaded ${overview.playlists.length} playlist(s) & ${overview.recent.length} recent track(s)`,
          entityType: 'music',
        },
      };
    }

    if (name === 'create_music_playlist') {
      const playlistName = typeof args.name === 'string' ? args.name.trim() : '';
      if (!playlistName) {
        return { output: { ok: false, saved: false, error: 'A playlist name is required.' } };
      }
      const description = typeof args.description === 'string' ? args.description.trim() : '';
      const searchQuery = typeof args.search_query === 'string' ? args.search_query.trim() : '';
      const songQueries = Array.isArray(args.song_queries)
        ? args.song_queries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0).slice(0, 15)
        : [];
      const trackCount =
        typeof args.track_count === 'number'
          ? Math.min(15, Math.max(1, Math.round(args.track_count)))
          : 5;

      // 1. Always create the real playlist row in Supabase first
      const playlist = await createUserPlaylist(userClient, userId, {
        name: playlistName,
        description,
      });

      const resolvedTracks: YouTubeTrackSummary[] = [];
      const seenIds = new Set<string>();
      const failedQueries: string[] = [];
      let searchWarning: string | null = null;

      // 2. Populate from explicit song_queries / direct URLs
      for (const q of songQueries) {
        try {
          const found = await resolveTracksForQuery(q.trim(), 1);
          if (found[0] && !seenIds.has(found[0].video_id)) {
            seenIds.add(found[0].video_id);
            resolvedTracks.push(found[0]);
          } else if (found.length === 0) {
            failedQueries.push(q);
          }
        } catch (err) {
          const mapped = mapYouTubeError(err);
          failedQueries.push(`${q} (${mapped.code})`);
          if (mapped.code === 'YOUTUBE_API_KEY_MISSING' || mapped.code === 'YOUTUBE_QUOTA_EXCEEDED') {
            searchWarning = mapped.message;
            break;
          }
        }
      }

      // 3. Populate from a single search_query (e.g., "popular amapiano songs")
      if (searchQuery) {
        try {
          const found = await resolveTracksForQuery(searchQuery, trackCount);
          for (const t of found) {
            if (!seenIds.has(t.video_id) && resolvedTracks.length < 15) {
              seenIds.add(t.video_id);
              resolvedTracks.push(t);
            }
          }
          if (found.length === 0) {
            failedQueries.push(searchQuery);
          }
        } catch (err) {
          const mapped = mapYouTubeError(err);
          searchWarning = mapped.message;
        }
      }

      let addedTracks: Array<{
        item_id: string;
        video_id: string;
        title: string;
        channel_title: string;
        url: string;
      }> = [];

      if (resolvedTracks.length > 0) {
        const result = await addTracksToUserPlaylist(userClient, userId, playlist.id, resolvedTracks);
        addedTracks = result.added.map((t) => ({
          item_id: t.id,
          video_id: t.video_id,
          title: t.title,
          channel_title: t.channel_title,
          url: t.url,
        }));
      }

      return {
        output: {
          ok: true,
          saved: true,
          provider: 'youtube',
          playlist: {
            id: playlist.id,
            name: playlist.name,
            description: playlist.description,
            trackCount: addedTracks.length,
          },
          addedTracks,
          failedQueries,
          warning: searchWarning,
          note:
            addedTracks.length > 0
              ? `Real YouTube playlist "${playlist.name}" was created in Supabase with ${addedTracks.length} track(s). It is now visible in the Music page (/app/music).`
              : `Real YouTube playlist "${playlist.name}" was created in Supabase (currently 0 tracks). Tell the user honestly that the playlist exists on the Music page${searchWarning ? `, and explain why tracks were not added: ${searchWarning}` : '.'}`,
        },
        action: {
          tool: 'create_music_playlist',
          summary: `Created playlist "${playlist.name}" (${addedTracks.length} track${addedTracks.length === 1 ? '' : 's'})`,
          entityType: 'music',
          entityId: playlist.id,
        },
      };
    }

    if (name === 'add_to_music_playlist') {
      const playlistId = typeof args.playlist_id === 'string' ? args.playlist_id.trim() : undefined;
      const playlistName = typeof args.playlist_name === 'string' ? args.playlist_name.trim() : undefined;
      const singleQuery = typeof args.query === 'string' ? args.query.trim() : '';
      const listQueries = Array.isArray(args.song_queries)
        ? args.song_queries.filter((q): q is string => typeof q === 'string' && q.trim().length > 0).slice(0, 10)
        : [];
      const queries = [...(singleQuery ? [singleQuery] : []), ...listQueries];

      if (queries.length === 0) {
        return { output: { ok: false, saved: false, error: 'Please specify a song title, artist, or YouTube URL to add.' } };
      }

      const foundPlaylist = await findUserPlaylist(userClient, userId, { playlistId, playlistName });
      if (!foundPlaylist.playlist) {
        return {
          output: {
            ok: false,
            saved: false,
            code: 'PLAYLIST_NOT_FOUND',
            error: `Playlist "${playlistName || playlistId || ''}" was not found.`,
            availablePlaylists: foundPlaylist.available.map((p) => ({
              id: p.id,
              name: p.name,
              trackCount: p.items?.length || 0,
            })),
            note: 'Ask the user which existing playlist to use, or offer to create it with create_music_playlist.',
          },
        };
      }

      const resolvedTracks: YouTubeTrackSummary[] = [];
      const failedQueries: string[] = [];
      for (const q of queries) {
        try {
          const found = await resolveTracksForQuery(q, 1);
          if (found[0]) {
            resolvedTracks.push(found[0]);
          } else {
            failedQueries.push(q);
          }
        } catch (err) {
          const mapped = mapYouTubeError(err);
          failedQueries.push(`${q} (${mapped.code})`);
        }
      }

      if (resolvedTracks.length === 0) {
        return {
          output: {
            ok: false,
            saved: false,
            code: 'NO_RESULTS',
            error: `Could not resolve playable YouTube songs for: ${failedQueries.join(', ') || queries.join(', ')}`,
          },
        };
      }

      const { added, skippedDuplicates } = await addTracksToUserPlaylist(
        userClient,
        userId,
        foundPlaylist.playlist.id,
        resolvedTracks
      );

      return {
        output: {
          ok: true,
          saved: true,
          provider: 'youtube',
          playlist: {
            id: foundPlaylist.playlist.id,
            name: foundPlaylist.playlist.name,
          },
          addedCount: added.length,
          skippedDuplicates,
          addedTracks: added.map((t) => ({
            item_id: t.id,
            video_id: t.video_id,
            title: t.title,
            channel_title: t.channel_title,
            url: t.url,
          })),
          failedQueries,
        },
        action: {
          tool: 'add_to_music_playlist',
          summary: `Added ${added.length} track(s) to "${foundPlaylist.playlist.name}"`,
          entityType: 'music',
          entityId: foundPlaylist.playlist.id,
        },
      };
    }

    if (name === 'remove_from_music_playlist') {
      const playlistId = typeof args.playlist_id === 'string' ? args.playlist_id.trim() : undefined;
      const playlistName = typeof args.playlist_name === 'string' ? args.playlist_name.trim() : undefined;
      const itemId = typeof args.item_id === 'string' ? args.item_id.trim() : undefined;
      const videoId = typeof args.video_id === 'string' ? args.video_id.trim() : undefined;
      const titleQuery = typeof args.title_query === 'string' ? args.title_query.trim() : undefined;

      const foundPlaylist = await findUserPlaylist(userClient, userId, { playlistId, playlistName });
      if (!foundPlaylist.playlist) {
        return {
          output: {
            ok: false,
            saved: false,
            code: 'PLAYLIST_NOT_FOUND',
            error: `Playlist "${playlistName || playlistId || ''}" was not found.`,
            availablePlaylists: foundPlaylist.available.map((p) => ({ id: p.id, name: p.name })),
          },
        };
      }

      const removed = await removeTrackFromUserPlaylist(userClient, userId, foundPlaylist.playlist.id, {
        itemId,
        videoId,
        titleQuery,
      });

      if (!removed) {
        return {
          output: {
            ok: false,
            saved: false,
            code: 'TRACK_NOT_FOUND',
            error: `No matching track found in "${foundPlaylist.playlist.name}".`,
            playlistTracks: (foundPlaylist.playlist.items || []).map((i) => ({
              item_id: i.id,
              video_id: i.video_id,
              title: i.title,
            })),
          },
        };
      }

      return {
        output: {
          ok: true,
          saved: true,
          provider: 'youtube',
          playlist: { id: foundPlaylist.playlist.id, name: foundPlaylist.playlist.name },
          removedTrack: {
            item_id: removed.id,
            video_id: removed.video_id,
            title: removed.title,
            channel_title: removed.channel_title,
          },
        },
        action: {
          tool: 'remove_from_music_playlist',
          summary: `Removed "${removed.title}" from "${foundPlaylist.playlist.name}"`,
          entityType: 'music',
          entityId: foundPlaylist.playlist.id,
        },
      };
    }

    if (name === 'rename_music_playlist') {
      const playlistId = typeof args.playlist_id === 'string' ? args.playlist_id.trim() : undefined;
      const playlistName = typeof args.playlist_name === 'string' ? args.playlist_name.trim() : undefined;
      const newName = typeof args.new_name === 'string' ? args.new_name.trim() : '';
      const newDescription = typeof args.new_description === 'string' ? args.new_description : undefined;

      if (!newName) {
        return { output: { ok: false, saved: false, error: 'A new playlist name is required.' } };
      }

      const foundPlaylist = await findUserPlaylist(userClient, userId, { playlistId, playlistName });
      if (!foundPlaylist.playlist) {
        const all = await listUserPlaylistsWithItems(userClient, userId);
        return {
          output: {
            ok: false,
            saved: false,
            code: 'PLAYLIST_NOT_FOUND',
            error: `Playlist "${playlistName || playlistId || ''}" was not found.`,
            availablePlaylists: all.map((p) => ({ id: p.id, name: p.name })),
          },
        };
      }

      const updated = await renameUserPlaylist(userClient, userId, foundPlaylist.playlist.id, {
        name: newName,
        description: newDescription,
      });
      if (!updated) {
        return { output: { ok: false, saved: false, error: 'Unable to rename playlist.' } };
      }

      return {
        output: {
          ok: true,
          saved: true,
          provider: 'youtube',
          previousName: foundPlaylist.playlist.name,
          playlist: {
            id: updated.id,
            name: updated.name,
            description: updated.description,
          },
        },
        action: {
          tool: 'rename_music_playlist',
          summary: `Renamed playlist to "${updated.name}"`,
          entityType: 'music',
          entityId: updated.id,
        },
      };
    }

    if (name === 'delete_music_playlist') {
      const playlistId = typeof args.playlist_id === 'string' ? args.playlist_id.trim() : undefined;
      const playlistName = typeof args.playlist_name === 'string' ? args.playlist_name.trim() : undefined;
      const confirmed = args.confirmed === true;

      const foundPlaylist = await findUserPlaylist(userClient, userId, { playlistId, playlistName });
      if (!foundPlaylist.playlist) {
        return {
          output: {
            ok: false,
            saved: false,
            code: 'PLAYLIST_NOT_FOUND',
            error: `Playlist "${playlistName || playlistId || ''}" was not found.`,
            availablePlaylists: foundPlaylist.available.map((p) => ({ id: p.id, name: p.name })),
          },
        };
      }

      if (!confirmed) {
        return {
          output: {
            ok: false,
            saved: false,
            code: 'CONFIRMATION_REQUIRED',
            playlist: {
              id: foundPlaylist.playlist.id,
              name: foundPlaylist.playlist.name,
              trackCount: foundPlaylist.playlist.items?.length || 0,
            },
            note: `Ask the user to confirm permanently deleting playlist "${foundPlaylist.playlist.name}" before calling delete_music_playlist with confirmed=true.`,
          },
        };
      }

      const deleted = await deleteUserPlaylist(userClient, userId, foundPlaylist.playlist.id);
      return {
        output: {
          ok: deleted,
          saved: deleted,
          provider: 'youtube',
          deletedPlaylist: {
            id: foundPlaylist.playlist.id,
            name: foundPlaylist.playlist.name,
          },
        },
        action: deleted
          ? {
              tool: 'delete_music_playlist',
              summary: `Deleted playlist "${foundPlaylist.playlist.name}"`,
              entityType: 'music',
              entityId: foundPlaylist.playlist.id,
            }
          : undefined,
      };
    }

    return { output: { ok: false, error: `Unknown music tool: ${name}` } };
  } catch (err) {
    if (err && typeof err === 'object' && isMissingMusicTableError(err as { code?: string })) {
      return {
        output: {
          ok: false,
          saved: false,
          code: 'MIGRATION_REQUIRED',
          error: 'Music database tables are not created yet. Apply supabase/migrations/006_create_music_and_devices.sql.',
        },
      };
    }
    const mapped = mapYouTubeError(err);
    return {
      output: {
        ok: false,
        saved: false,
        code: mapped.code,
        error: mapped.message,
      },
    };
  }
}
