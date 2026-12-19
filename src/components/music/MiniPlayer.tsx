import {
  Disc3,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Video,
  VideoOff,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../../hooks/useLanguage';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext';
import { formatDurationMs } from '../../utilities/musicFormat';

export function MiniPlayer() {
  const { t } = useLanguage();
  const {
    overview,
    currentTrack,
    isPlaying,
    isBuffering,
    playbackConfirmed,
    positionMs,
    durationMs,
    showYouTubeViewport,
    setShowYouTubeViewport,
    togglePlayPause,
    nextTrack,
    previousTrack,
  } = useMusicPlayer();

  if (overview?.preferences.show_mini_player === false || !currentTrack) {
    return null;
  }

  const pct =
    durationMs > 0 ? Math.min(100, Math.max(0, (positionMs / durationMs) * 100)) : 0;

  return (
    <div
      role="region"
      aria-label={t.music.nowPlaying}
      className="sticky bottom-0 z-20 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0E1525]/95 backdrop-blur-md"
    >
      <div className="h-0.5 w-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
        <div
          className="h-full bg-blue-600 dark:bg-blue-400 transition-[width] duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="px-3 sm:px-6 h-14 flex items-center justify-between gap-3 max-w-5xl mx-auto">
        <Link
          to="/app/music"
          className="flex items-center gap-3 min-w-0 flex-1 group"
        >
          {currentTrack.thumbnail_url ? (
            <img
              src={currentTrack.thumbnail_url}
              alt={currentTrack.title}
              className="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
              <Disc3 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
          )}

          <div className="min-w-0">
            <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400">
              {currentTrack.title}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {currentTrack.channel_title} · {t.music.providerYouTube}
              {playbackConfirmed && isPlaying ? ` · ${t.music.statusPlaying}` : ''}
            </p>
          </div>
        </Link>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mr-1">
            {formatDurationMs(positionMs)} / {formatDurationMs(durationMs)}
          </span>

          <button
            type="button"
            onClick={() => setShowYouTubeViewport(!showYouTubeViewport)}
            aria-label={showYouTubeViewport ? t.music.hideVideo : t.music.showVideo}
            title={showYouTubeViewport ? t.music.hideVideo : t.music.showVideo}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {showYouTubeViewport ? (
              <VideoOff className="w-4 h-4" />
            ) : (
              <Video className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={previousTrack}
            aria-label={t.music.previous}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={isPlaying ? t.music.pause : t.music.play}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
          >
            {isPlaying && !isBuffering ? (
              <Pause className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={nextTrack}
            aria-label={t.music.next}
            className="w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <SkipForward className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
