import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '../hooks/useAuth';
import {
  addTrackToPlaylist,
  appendMusicQueueTrack,
  createMusicPlaylist,
  deleteMusicPlaylist,
  fetchMusicOverview,
  fetchMusicStatus,
  MusicApiClientError,
  persistMusicQueue,
  recordRecentMusicTrack,
  removeTrackFromPlaylist,
  updateMusicPlaylist,
  updateMusicPreferences,
} from '../services/musicService';
import type {
  BrowserDeviceCapabilities,
  MusicCommandPayload,
  MusicOverviewResponse,
  MusicPlaylist,
  MusicPreferences,
  YouTubeTrack,
} from '../types/music';

interface YTPlayerInstance {
  loadVideoById: (id: string, startSeconds?: number) => void;
  cueVideoById: (id: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        opts: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (event: { data: number }) => void;
            onError?: (event: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface MusicPlayerContextValue {
  overview: MusicOverviewResponse | null;
  youtubeSearchConfigured: boolean;
  loadingOverview: boolean;
  migrationRequired: boolean;
  overviewError: string | null;
  playerError: string | null;
  clearPlayerError: () => void;

  // Active YouTube playback state
  currentTrack: YouTubeTrack | null;
  queue: YouTubeTrack[];
  recentTracks: YouTubeTrack[];
  currentIndex: number;
  isPlaying: boolean;
  isBuffering: boolean;
  playbackConfirmed: boolean;
  positionMs: number;
  durationMs: number;
  volume: number;
  shuffle: boolean;
  repeatMode: 'off' | 'queue' | 'one';
  showYouTubeViewport: boolean;
  setShowYouTubeViewport: (show: boolean) => void;

  // Browser & Media Session capabilities
  browserCapabilities: BrowserDeviceCapabilities;
  voiceListening: boolean;
  lastVoiceTranscript: string | null;
  voiceError: string | null;

  // Actions
  refreshOverview: () => Promise<void>;
  savePreferences: (patch: Partial<Omit<MusicPreferences, 'user_id'>>) => Promise<void>;
  playTrack: (track: YouTubeTrack, newQueue?: YouTubeTrack[]) => Promise<void>;
  playQueueIndex: (index: number) => Promise<void>;
  enqueueTrack: (track: YouTubeTrack) => Promise<void>;
  removeQueueIndex: (index: number) => Promise<void>;
  clearQueue: () => Promise<void>;
  togglePlayPause: () => Promise<void>;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
  seekToMs: (ms: number) => Promise<void>;
  setVolumePercent: (vol: number) => Promise<void>;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;

  createPlaylist: (name: string, description?: string) => Promise<MusicPlaylist>;
  renamePlaylist: (playlistId: string, name: string, description?: string) => Promise<void>;
  deletePlaylist: (playlistId: string) => Promise<void>;
  addToPlaylist: (playlistId: string, track: YouTubeTrack) => Promise<void>;
  removeFromPlaylist: (playlistId: string, itemId: string) => Promise<void>;
  playPlaylist: (playlist: MusicPlaylist, startIndex?: number) => Promise<void>;

  refreshBrowserCapabilities: () => Promise<void>;
  toggleVoiceListening: () => void;
  applyAssistantMusicCommand: (cmd: MusicCommandPayload) => Promise<void>;
}

const MusicPlayerContext = createContext<MusicPlayerContextValue | null>(null);

const LOCAL_RECENT_STORAGE_PREFIX = 'genic_yt_recent_v1_';

function readLocalRecent(userId: string | undefined): YouTubeTrack[] {
  if (!userId) return [];
  try {
    const raw = window.localStorage.getItem(`${LOCAL_RECENT_STORAGE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as YouTubeTrack[]).slice(0, 20) : [];
  } catch {
    return [];
  }
}

function writeLocalRecent(userId: string | undefined, items: YouTubeTrack[]): void {
  if (!userId) return;
  try {
    window.localStorage.setItem(
      `${LOCAL_RECENT_STORAGE_PREFIX}${userId}`,
      JSON.stringify(items.slice(0, 20))
    );
  } catch {
    // Ignore storage quota errors
  }
}

let ytScriptPromise: Promise<void> | null = null;
function loadYouTubeIframeApi(): Promise<void> {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (ytScriptPromise) return ytScriptPromise;

  ytScriptPromise = new Promise<void>((resolve, reject) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve();
    };
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (existing) {
      const checkTimer = window.setInterval(() => {
        if (window.YT?.Player) {
          window.clearInterval(checkTimer);
          resolve();
        }
      }, 150);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      ytScriptPromise = null;
      reject(new Error('Failed to load the official YouTube IFrame Player API.'));
    };
    document.head.appendChild(script);
  });
  return ytScriptPromise;
}

function formatYouTubePlayerError(code: number): string {
  switch (code) {
    case 2:
      return 'Invalid YouTube video ID or playback parameter.';
    case 5:
      return 'The video could not play in the HTML5 embedded player.';
    case 100:
      return 'This YouTube video was not found, deleted, or marked private.';
    case 101:
    case 150:
      return 'This YouTube video is restricted from embedded playback by the owner, copyright holder, or region rules.';
    default:
      return `YouTube player reported an error (code ${code}).`;
  }
}

export function MusicPlayerProvider({ children }: { children: ReactNode }) {
  const { session, user } = useAuth();
  const token = session?.access_token || '';
  const userId = user?.id;

  const [overview, setOverview] = useState<MusicOverviewResponse | null>(null);
  const [youtubeSearchConfigured, setYoutubeSearchConfigured] = useState(false);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);

  const [queue, setQueue] = useState<YouTubeTrack[]>([]);
  const [recentTracks, setRecentTracks] = useState<YouTubeTrack[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [playbackConfirmed, setPlaybackConfirmed] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [volume, setVolume] = useState(80);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<'off' | 'queue' | 'one'>('off');
  const [showYouTubeViewport, setShowYouTubeViewport] = useState(false);

  const [browserCapabilities, setBrowserCapabilities] = useState<BrowserDeviceCapabilities>({
    mediaSessionSupported: typeof navigator !== 'undefined' && 'mediaSession' in navigator,
    keyboardMediaKeysSupported: true,
    speechRecognitionSupported: false,
    microphonePermission: 'prompt',
    isSecureContext: typeof window !== 'undefined' ? window.isSecureContext : false,
    pwaInstalled: false,
  });
  const [voiceListening, setVoiceListening] = useState(false);
  const [lastVoiceTranscript, setLastVoiceTranscript] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const pendingYtLoadRef = useRef<{ videoId: string; autoplay: boolean } | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  const queueRef = useRef<YouTubeTrack[]>([]);
  queueRef.current = queue;
  const currentIndexRef = useRef<number>(-1);
  currentIndexRef.current = currentIndex;
  const repeatRef = useRef<'off' | 'queue' | 'one'>('off');
  repeatRef.current = repeatMode;
  const shuffleRef = useRef(false);
  shuffleRef.current = shuffle;
  const volumeRef = useRef(80);
  volumeRef.current = volume;

  const currentTrack: YouTubeTrack | null =
    currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  const refreshBrowserCapabilities = useCallback(async () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => unknown;
      webkitSpeechRecognition?: new () => unknown;
    };
    const speechSupported = Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
    const mediaSessionSupported = 'mediaSession' in navigator;
    const pwaInstalled =
      window.matchMedia?.('(display-mode: standalone)').matches === true;

    let micPerm: BrowserDeviceCapabilities['microphonePermission'] = navigator.mediaDevices
      ? 'prompt'
      : 'unsupported';

    if (navigator.permissions?.query) {
      try {
        const res = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        micPerm = res.state as BrowserDeviceCapabilities['microphonePermission'];
      } catch {
        // Some browsers reject querying microphone permission
      }
    }

    setBrowserCapabilities({
      mediaSessionSupported,
      keyboardMediaKeysSupported: true,
      speechRecognitionSupported: speechSupported,
      microphonePermission: micPerm,
      isSecureContext: window.isSecureContext,
      pwaInstalled,
    });
  }, []);

  useEffect(() => {
    refreshBrowserCapabilities();
  }, [refreshBrowserCapabilities]);

  const refreshOverview = useCallback(async () => {
    if (!token) {
      setOverview(null);
      setQueue([]);
      setRecentTracks([]);
      setCurrentIndex(-1);
      return;
    }

    setLoadingOverview(true);
    setOverviewError(null);
    try {
      const data = await fetchMusicOverview(token);
      setOverview(data);
      setYoutubeSearchConfigured(data.youtubeSearchConfigured);
      setMigrationRequired(false);
      setVolume(data.preferences.default_volume ?? 80);
      if (data.preferences.show_video_by_default) {
        setShowYouTubeViewport(true);
      }
      setQueue(data.queue);
      setRecentTracks(data.recent.length > 0 ? data.recent : readLocalRecent(userId));
      const curIdx = data.queue.findIndex((item) => item.is_current);
      setCurrentIndex(curIdx !== -1 ? curIdx : data.queue.length > 0 ? 0 : -1);
    } catch (err) {
      // Still check lightweight status so we know whether YOUTUBE_API_KEY is configured
      try {
        const status = await fetchMusicStatus(token);
        setYoutubeSearchConfigured(status.youtubeSearchConfigured);
      } catch {
        // Ignore secondary status failure
      }
      setRecentTracks(readLocalRecent(userId));

      if (err instanceof MusicApiClientError && err.code === 'MIGRATION_REQUIRED') {
        setMigrationRequired(true);
        setOverviewError(err.message);
      } else {
        setOverviewError(
          err instanceof Error ? err.message : 'Unable to load music workspace.'
        );
      }
    } finally {
      setLoadingOverview(false);
    }
  }, [token, userId]);

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview]);

  const recordRecent = useCallback(
    async (track: YouTubeTrack) => {
      const stamped: YouTubeTrack = {
        ...track,
        provider: 'youtube',
        played_at: new Date().toISOString(),
      };
      setRecentTracks((prev) => {
        const deduped = [stamped, ...prev.filter((t) => t.video_id !== track.video_id)].slice(0, 20);
        writeLocalRecent(userId, deduped);
        return deduped;
      });
      if (token && !migrationRequired) {
        try {
          const persisted = await recordRecentMusicTrack(token, track);
          setRecentTracks(persisted);
          writeLocalRecent(userId, persisted);
        } catch {
          // Non-fatal; keep local list
        }
      }
    },
    [token, userId, migrationRequired]
  );

  const ensureYouTubePlayer = useCallback(
    async (initialVideoId?: string, autoplay = true) => {
      await loadYouTubeIframeApi();
      if (!ytHostRef.current || !window.YT?.Player) {
        throw new Error('YouTube player container unavailable.');
      }
      if (ytPlayerRef.current) {
        return ytPlayerRef.current;
      }

      if (initialVideoId) {
        pendingYtLoadRef.current = { videoId: initialVideoId, autoplay };
      }

      const mountTarget = document.createElement('div');
      ytHostRef.current.innerHTML = '';
      ytHostRef.current.appendChild(mountTarget);

      return new Promise<YTPlayerInstance>((resolve) => {
        const player = new window.YT!.Player(mountTarget, {
          height: '100%',
          width: '100%',
          videoId: initialVideoId || '',
          playerVars: {
            autoplay: autoplay ? 1 : 0,
            controls: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              ytReadyRef.current = true;
              player.setVolume(volumeRef.current);
              const pending = pendingYtLoadRef.current;
              pendingYtLoadRef.current = null;
              if (pending && pending.videoId && pending.videoId !== initialVideoId) {
                if (pending.autoplay) {
                  player.loadVideoById(pending.videoId, 0);
                } else {
                  player.cueVideoById(pending.videoId, 0);
                }
              }
              resolve(player);
            },
            onStateChange: (event) => {
              const YTState = window.YT?.PlayerState;
              const playingVal = YTState?.PLAYING ?? 1;
              const pausedVal = YTState?.PAUSED ?? 2;
              const bufferingVal = YTState?.BUFFERING ?? 3;
              const endedVal = YTState?.ENDED ?? 0;

              if (event.data === playingVal) {
                setIsPlaying(true);
                setIsBuffering(false);
                setPlaybackConfirmed(true);
                setPlayerError(null);
                const dur = player.getDuration();
                if (dur > 0) setDurationMs(Math.round(dur * 1000));
              } else if (event.data === pausedVal) {
                setIsPlaying(false);
                setIsBuffering(false);
              } else if (event.data === bufferingVal) {
                setIsBuffering(true);
              } else if (event.data === endedVal) {
                setIsPlaying(false);
                setIsBuffering(false);
                setPlaybackConfirmed(false);
                window.dispatchEvent(new CustomEvent('genic:yt-track-ended'));
              }
            },
            onError: (event) => {
              setIsPlaying(false);
              setIsBuffering(false);
              setPlaybackConfirmed(false);
              setPlayerError(formatYouTubePlayerError(event.data));
            },
          },
        });
        ytPlayerRef.current = player;
      });
    },
    []
  );

  // Sync progress timer while playing
  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      const p = ytPlayerRef.current;
      if (!p || !ytReadyRef.current) return;
      try {
        const cur = p.getCurrentTime();
        const dur = p.getDuration();
        if (Number.isFinite(cur)) setPositionMs(Math.round(cur * 1000));
        if (Number.isFinite(dur) && dur > 0) setDurationMs(Math.round(dur * 1000));
      } catch {
        // Ignore transient YouTube getter error
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const startYouTubeTrack = useCallback(
    async (track: YouTubeTrack) => {
      setPlayerError(null);
      setPlaybackConfirmed(false);
      setPositionMs(0);
      setDurationMs(track.duration_ms || 0);
      setIsBuffering(true);

      try {
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.setVolume(volumeRef.current);
          ytPlayerRef.current.loadVideoById(track.video_id, 0);
        } else {
          await ensureYouTubePlayer(track.video_id, true);
        }
        recordRecent(track);
      } catch (err) {
        setIsBuffering(false);
        setIsPlaying(false);
        setPlayerError(
          err instanceof Error ? err.message : 'Unable to initialize YouTube player.'
        );
      }
    },
    [ensureYouTubePlayer, recordRecent]
  );

  const playTrack = useCallback(
    async (track: YouTubeTrack, newQueue?: YouTubeTrack[]) => {
      setPlayerError(null);
      const nextQueue =
        newQueue && newQueue.length > 0
          ? newQueue
          : queueRef.current.some((q) => q.video_id === track.video_id)
            ? queueRef.current
            : [track, ...queueRef.current];

      const idx = nextQueue.findIndex((q) => q.video_id === track.video_id);
      const resolvedIdx = idx >= 0 ? idx : 0;

      setQueue(nextQueue);
      setCurrentIndex(resolvedIdx);

      if (token && !migrationRequired) {
        persistMusicQueue(token, nextQueue, resolvedIdx).catch(() => undefined);
      }

      await startYouTubeTrack(track);
    },
    [token, migrationRequired, startYouTubeTrack]
  );

  const playQueueIndex = useCallback(
    async (index: number) => {
      const list = queueRef.current;
      if (index < 0 || index >= list.length) return;
      const track = list[index];
      setCurrentIndex(index);
      if (token && !migrationRequired) {
        persistMusicQueue(token, list, index).catch(() => undefined);
      }
      await startYouTubeTrack(track);
    },
    [token, migrationRequired, startYouTubeTrack]
  );

  const nextTrack = useCallback(async () => {
    setPlayerError(null);
    const list = queueRef.current;
    if (list.length === 0) return;

    let nextIdx: number;
    if (shuffleRef.current && list.length > 1) {
      nextIdx = Math.floor(Math.random() * list.length);
      if (nextIdx === currentIndexRef.current) {
        nextIdx = (nextIdx + 1) % list.length;
      }
    } else {
      nextIdx = currentIndexRef.current + 1;
      if (nextIdx >= list.length) {
        if (repeatRef.current === 'queue') {
          nextIdx = 0;
        } else {
          setIsPlaying(false);
          return;
        }
      }
    }
    await playQueueIndex(nextIdx);
  }, [playQueueIndex]);

  const previousTrack = useCallback(async () => {
    setPlayerError(null);
    const list = queueRef.current;
    if (list.length === 0) return;
    if (positionMs > 4000 && ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.seekTo(0, true);
      setPositionMs(0);
      return;
    }
    const prevIdx =
      currentIndexRef.current > 0 ? currentIndexRef.current - 1 : list.length - 1;
    await playQueueIndex(prevIdx);
  }, [positionMs, playQueueIndex]);

  // Handle YouTube video end automatically
  useEffect(() => {
    const onEnded = () => {
      if (repeatRef.current === 'one' && currentIndexRef.current >= 0) {
        playQueueIndex(currentIndexRef.current);
      } else if (overview?.preferences.autoplay_queue !== false) {
        nextTrack();
      }
    };
    window.addEventListener('genic:yt-track-ended', onEnded);
    return () => window.removeEventListener('genic:yt-track-ended', onEnded);
  }, [overview?.preferences.autoplay_queue, playQueueIndex, nextTrack]);

  const togglePlayPause = useCallback(async () => {
    setPlayerError(null);
    const track = queueRef.current[currentIndexRef.current];
    if (!ytPlayerRef.current || !ytReadyRef.current) {
      if (track) {
        await startYouTubeTrack(track);
      }
      return;
    }
    if (isPlaying) {
      ytPlayerRef.current.pauseVideo();
      setIsPlaying(false);
    } else {
      ytPlayerRef.current.playVideo();
    }
  }, [isPlaying, startYouTubeTrack]);

  const seekToMs = useCallback(async (ms: number) => {
    const clamped = Math.max(0, Math.round(ms));
    setPositionMs(clamped);
    if (ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.seekTo(clamped / 1000, true);
    }
  }, []);

  const setVolumePercent = useCallback(async (vol: number) => {
    const clamped = Math.min(100, Math.max(0, Math.round(vol)));
    setVolume(clamped);
    if (ytPlayerRef.current && ytReadyRef.current) {
      ytPlayerRef.current.setVolume(clamped);
    }
  }, []);

  // Sync Media Session API
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (overview?.preferences.media_session_enabled === false) {
      navigator.mediaSession.playbackState = 'none';
      return;
    }

    if (currentTrack) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: currentTrack.title,
          artist: currentTrack.channel_title || 'YouTube',
          album: 'YouTube',
          artwork: currentTrack.thumbnail_url
            ? [{ src: currentTrack.thumbnail_url, sizes: '480x360', type: 'image/jpeg' }]
            : [],
        });
      } catch {
        // Older browser fallback
      }
    }

    navigator.mediaSession.playbackState = isPlaying
      ? 'playing'
      : currentTrack
        ? 'paused'
        : 'none';

    const safeSet = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Unsupported action
      }
    };

    safeSet('play', () => {
      if (!isPlaying) togglePlayPause();
    });
    safeSet('pause', () => {
      if (isPlaying) togglePlayPause();
    });
    safeSet('nexttrack', () => {
      nextTrack();
    });
    safeSet('previoustrack', () => {
      previousTrack();
    });
    safeSet('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        seekToMs(details.seekTime * 1000);
      }
    });
  }, [
    currentTrack,
    isPlaying,
    overview?.preferences.media_session_enabled,
    togglePlayPause,
    nextTrack,
    previousTrack,
    seekToMs,
  ]);

  // Listen to supported hardware keyboard media keys
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'MediaPlayPause') {
        ev.preventDefault();
        togglePlayPause();
      } else if (ev.key === 'MediaTrackNext') {
        ev.preventDefault();
        nextTrack();
      } else if (ev.key === 'MediaTrackPrevious') {
        ev.preventDefault();
        previousTrack();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlayPause, nextTrack, previousTrack]);

  const enqueueTrack = useCallback(
    async (track: YouTubeTrack) => {
      const next = [...queueRef.current, { ...track, provider: 'youtube' as const }];
      setQueue(next);
      if (currentIndexRef.current === -1) {
        setCurrentIndex(0);
      }
      if (token && !migrationRequired) {
        await appendMusicQueueTrack(token, track).catch(() => undefined);
      }
    },
    [token, migrationRequired]
  );

  const removeQueueIndex = useCallback(
    async (index: number) => {
      const list = [...queueRef.current];
      if (index < 0 || index >= list.length) return;
      list.splice(index, 1);
      let nextIdx = currentIndexRef.current;
      if (list.length === 0) {
        nextIdx = -1;
        setIsPlaying(false);
        setPlaybackConfirmed(false);
      } else if (index < nextIdx) {
        nextIdx -= 1;
      } else if (nextIdx >= list.length) {
        nextIdx = list.length - 1;
      }
      setQueue(list);
      setCurrentIndex(nextIdx);
      if (token && !migrationRequired) {
        await persistMusicQueue(token, list, nextIdx).catch(() => undefined);
      }
    },
    [token, migrationRequired]
  );

  const clearQueue = useCallback(async () => {
    setQueue([]);
    setCurrentIndex(-1);
    ytPlayerRef.current?.stopVideo?.();
    setIsPlaying(false);
    setPlaybackConfirmed(false);
    if (token && !migrationRequired) {
      await persistMusicQueue(token, [], -1).catch(() => undefined);
    }
  }, [token, migrationRequired]);

  const savePreferences = useCallback(
    async (patch: Partial<Omit<MusicPreferences, 'user_id'>>) => {
      if (!token) return;
      const updated = await updateMusicPreferences(token, patch);
      setOverview((prev) => (prev ? { ...prev, preferences: updated } : prev));
      if (typeof updated.default_volume === 'number') {
        setVolume(updated.default_volume);
        ytPlayerRef.current?.setVolume?.(updated.default_volume);
      }
      if (typeof updated.show_video_by_default === 'boolean') {
        setShowYouTubeViewport(updated.show_video_by_default);
      }
    },
    [token]
  );

  const createPlaylist = useCallback(
    async (name: string, description = '') => {
      if (!token) throw new Error('Sign in required.');
      const created = await createMusicPlaylist(token, { name, description });
      await refreshOverview();
      return created;
    },
    [token, refreshOverview]
  );

  const renamePlaylist = useCallback(
    async (playlistId: string, name: string, description?: string) => {
      if (!token) throw new Error('Sign in required.');
      await updateMusicPlaylist(token, playlistId, { name, description });
      await refreshOverview();
    },
    [token, refreshOverview]
  );

  const deletePlaylist = useCallback(
    async (playlistId: string) => {
      if (!token) return;
      await deleteMusicPlaylist(token, playlistId);
      await refreshOverview();
    },
    [token, refreshOverview]
  );

  const addToPlaylist = useCallback(
    async (playlistId: string, track: YouTubeTrack) => {
      if (!token) return;
      await addTrackToPlaylist(token, playlistId, track);
      await refreshOverview();
    },
    [token, refreshOverview]
  );

  const removeFromPlaylist = useCallback(
    async (playlistId: string, itemId: string) => {
      if (!token) return;
      await removeTrackFromPlaylist(token, playlistId, itemId);
      await refreshOverview();
    },
    [token, refreshOverview]
  );

  const playPlaylist = useCallback(
    async (playlist: MusicPlaylist, startIndex = 0) => {
      if (!playlist.items || playlist.items.length === 0) return;
      const idx = Math.max(0, Math.min(playlist.items.length - 1, startIndex));
      await playTrack(playlist.items[idx], playlist.items);
    },
    [playTrack]
  );

  const applyAssistantMusicCommand = useCallback(
    async (cmd: MusicCommandPayload) => {
      if (cmd.action === 'play_track' && cmd.track) {
        await playTrack(cmd.track, cmd.queue);
      } else if (cmd.action === 'enqueue_track' && cmd.track) {
        await enqueueTrack(cmd.track);
      } else if (cmd.action === 'pause') {
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.pauseVideo();
          setIsPlaying(false);
        }
      } else if (cmd.action === 'resume') {
        if (ytPlayerRef.current && ytReadyRef.current) {
          ytPlayerRef.current.playVideo();
        } else if (queueRef.current[currentIndexRef.current]) {
          await startYouTubeTrack(queueRef.current[currentIndexRef.current]);
        }
      } else if (cmd.action === 'next') {
        await nextTrack();
      } else if (cmd.action === 'previous') {
        await previousTrack();
      } else if (cmd.action === 'seek' && typeof cmd.positionMs === 'number') {
        await seekToMs(cmd.positionMs);
      } else if (cmd.action === 'set_volume' && typeof cmd.volumePercent === 'number') {
        await setVolumePercent(cmd.volumePercent);
      }
    },
    [playTrack, enqueueTrack, startYouTubeTrack, nextTrack, previousTrack, seekToMs, setVolumePercent]
  );

  // Listen to global assistant music commands dispatched from AssistantPage
  useEffect(() => {
    const handler = (ev: Event) => {
      const cmd = (ev as CustomEvent<MusicCommandPayload>).detail;
      if (cmd) {
        applyAssistantMusicCommand(cmd);
      }
    };
    window.addEventListener('genic:assistant-music-command', handler);
    const playlistRefreshHandler = () => {
      refreshOverview();
    };
    window.addEventListener('genic:music-playlists-updated', playlistRefreshHandler);
    return () => {
      window.removeEventListener('genic:assistant-music-command', handler);
      window.removeEventListener('genic:music-playlists-updated', playlistRefreshHandler);
    };
  }, [applyAssistantMusicCommand, refreshOverview]);

  const toggleVoiceListening = useCallback(() => {
    setVoiceError(null);
    if (voiceListening && speechRecRef.current) {
      speechRecRef.current.stop();
      setVoiceListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: ((ev: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: ((ev: { error: string }) => void) | null;
        onend: (() => void) | null;
        start: () => void;
        stop: () => void;
      };
    };

    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) {
      setVoiceError('Browser Speech Recognition is not supported in this browser.');
      return;
    }

    try {
      const rec = new Rec();
      rec.lang = 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() || '';
        setLastVoiceTranscript(transcript);
        const lower = transcript.toLowerCase();
        if (lower.includes('pause') || lower.includes('stop')) {
          if (isPlaying) togglePlayPause();
        } else if (lower.includes('resume') || lower === 'play') {
          if (!isPlaying) togglePlayPause();
        } else if (lower.includes('next') || lower.includes('skip')) {
          nextTrack();
        } else if (lower.includes('previous') || lower.includes('back')) {
          previousTrack();
        }
      };
      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          setVoiceError('Microphone permission was denied by the browser.');
        } else {
          setVoiceError(`Voice recognition error: ${ev.error}`);
        }
        setVoiceListening(false);
        refreshBrowserCapabilities();
      };
      rec.onend = () => {
        setVoiceListening(false);
      };
      speechRecRef.current = rec;
      setVoiceListening(true);
      rec.start();
    } catch (err) {
      setVoiceListening(false);
      setVoiceError(
        err instanceof Error ? err.message : 'Unable to start browser voice recognition.'
      );
    }
  }, [voiceListening, isPlaying, togglePlayPause, nextTrack, previousTrack, refreshBrowserCapabilities]);

  return (
    <MusicPlayerContext.Provider
      value={{
        overview,
        youtubeSearchConfigured,
        loadingOverview,
        migrationRequired,
        overviewError,
        playerError,
        clearPlayerError: () => setPlayerError(null),
        currentTrack,
        queue,
        recentTracks,
        currentIndex,
        isPlaying,
        isBuffering,
        playbackConfirmed,
        positionMs,
        durationMs,
        volume,
        shuffle,
        repeatMode,
        showYouTubeViewport,
        setShowYouTubeViewport,
        browserCapabilities,
        voiceListening,
        lastVoiceTranscript,
        voiceError,
        refreshOverview,
        savePreferences,
        playTrack,
        playQueueIndex,
        enqueueTrack,
        removeQueueIndex,
        clearQueue,
        togglePlayPause,
        nextTrack,
        previousTrack,
        seekToMs,
        setVolumePercent,
        toggleShuffle: () => setShuffle((prev) => !prev),
        cycleRepeatMode: () =>
          setRepeatMode((prev) =>
            prev === 'off' ? 'queue' : prev === 'queue' ? 'one' : 'off'
          ),
        createPlaylist,
        renamePlaylist,
        deletePlaylist,
        addToPlaylist,
        removeFromPlaylist,
        playPlaylist,
        refreshBrowserCapabilities,
        toggleVoiceListening,
        applyAssistantMusicCommand,
      }}
    >
      {children}

      {/* Stationary persistent YouTube IFrame Player host (never unmounted across route navigation) */}
      <div
        className={
          showYouTubeViewport && currentTrack
            ? 'fixed bottom-20 right-4 sm:right-6 z-40 w-72 sm:w-80 aspect-video rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-950 shadow-xl'
            : 'fixed -left-[9999px] top-0 w-[320px] h-[180px] opacity-0 pointer-events-none'
        }
        aria-hidden={!showYouTubeViewport || !currentTrack}
      >
        <div ref={ytHostRef} className="w-full h-full" />
      </div>
    </MusicPlayerContext.Provider>
  );
}

export function useMusicPlayer(): MusicPlayerContextValue {
  const ctx = useContext(MusicPlayerContext);
  if (!ctx) {
    throw new Error('useMusicPlayer must be used inside MusicPlayerProvider.');
  }
  return ctx;
}
