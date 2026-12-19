import { z } from 'zod';

export const updateMusicPreferencesSchema = z.object({
  default_volume: z.number().int().min(0).max(100).optional(),
  autoplay_queue: z.boolean().optional(),
  media_session_enabled: z.boolean().optional(),
  show_mini_player: z.boolean().optional(),
  show_video_by_default: z.boolean().optional(),
  voice_commands_enabled: z.boolean().optional(),
});

export const createPlaylistSchema = z.object({
  name: z.string().trim().min(1, 'Playlist name is required.').max(120),
  description: z.string().trim().max(500).optional().default(''),
});

export const updatePlaylistSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(500).optional(),
});

export const youtubeTrackMetadataSchema = z.object({
  video_id: z.string().trim().min(1).max(64),
  url: z.string().trim().min(1).max(500),
  title: z.string().trim().min(1).max(300),
  channel_title: z.string().trim().max(240).optional().default('YouTube'),
  thumbnail_url: z.string().trim().url().max(1000).nullable().optional(),
  duration_ms: z.number().int().min(0).max(86_400_000).nullable().optional(),
});

export const updateQueueSchema = z.object({
  items: z.array(youtubeTrackMetadataSchema).max(200),
  current_index: z.number().int().min(-1).max(199).optional().default(0),
});

export const uuidParamSchema = z.string().uuid();
