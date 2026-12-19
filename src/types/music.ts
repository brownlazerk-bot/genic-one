export interface YouTubeTrack {
  id?: string;
  provider: 'youtube';
  video_id: string;
  url: string;
  title: string;
  channel_title: string;
  thumbnail_url: string | null;
  duration_ms: number | null;
  published_at?: string | null;
  region_restricted?: boolean;
  sort_order?: number;
  is_current?: boolean;
  played_at?: string;
}

export interface MusicPlaylist {
  id: string;
  user_id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  items: YouTubeTrack[];
}

export interface MusicPreferences {
  user_id: string;
  default_volume: number;
  autoplay_queue: boolean;
  media_session_enabled: boolean;
  show_mini_player: boolean;
  show_video_by_default: boolean;
  voice_commands_enabled: boolean;
}

export interface MusicStatusResponse {
  provider: 'youtube';
  youtubeSearchConfigured: boolean;
  iframePlayerSupported: boolean;
}

export interface MusicOverviewResponse {
  youtubeSearchConfigured: boolean;
  preferences: MusicPreferences;
  playlists: MusicPlaylist[];
  queue: YouTubeTrack[];
  recent: YouTubeTrack[];
}

export interface MusicCommandPayload {
  action:
    | 'play_track'
    | 'enqueue_track'
    | 'pause'
    | 'resume'
    | 'next'
    | 'previous'
    | 'seek'
    | 'set_volume';
  provider: 'youtube';
  track?: YouTubeTrack;
  queue?: YouTubeTrack[];
  positionMs?: number;
  volumePercent?: number;
}

export interface BrowserDeviceCapabilities {
  mediaSessionSupported: boolean;
  keyboardMediaKeysSupported: boolean;
  speechRecognitionSupported: boolean;
  microphonePermission: 'granted' | 'denied' | 'prompt' | 'unsupported';
  isSecureContext: boolean;
  pwaInstalled: boolean;
}
