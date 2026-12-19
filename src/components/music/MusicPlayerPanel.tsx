import {
  CheckCircle2,
  Disc3,
  ExternalLink,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Youtube,
} from 'lucide-react';
import { useLanguage } from '../../hooks/useLanguage';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext';
import { cn } from '../../utilities/cn';
import { formatDurationMs, getYouTubeWatchUrl } from '../../utilities/musicFormat';

export function MusicPlayerPanel() {
  const { t } = useLanguage();
  const {
    currentTrack,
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
    togglePlayPause,
    nextTrack,
    previousTrack,
    seekToMs,
    setVolumePercent,
    toggleShuffle,
    cycleRepeatMode,
  } = useMusicPlayer();

  const statusText = isBuffering
    ? t.music.statusBuffering
    : isPlaying
      ? t.music.statusPlaying
      : currentTrack
        ? t.music.statusPaused
        : t.music.statusIdle;

  return (
    <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
          <Youtube className="w-4 h-4 text-red-600 dark:text-red-400" />
          <span>{t.music.nowPlaying}</span>
          <span aria-hidden="true">·</span>
          <span
            className={cn(
              'font-semibold',
              isPlaying && playbackConfirmed
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-700 dark:text-slate-300'
            )}
          >
            {statusText}
          </span>
        </div>

        {currentTrack && playbackConfirmed && isPlaying ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{t.music.playbackConfirmedBadge}</span>
          </span>
        ) : (
          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
            {t.music.providerYouTube} IFrame Player
          </span>
        )}
      </div>

      {!currentTrack ? (
        <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl px-4">
          <Disc3 className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.music.nothingPlaying}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {t.music.nothingPlayingDesc}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            {currentTrack.thumbnail_url ? (
              <img
                src={currentTrack.thumbnail_url}
                alt={currentTrack.title}
                className="w-28 h-20 sm:w-36 sm:h-24 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-28 h-20 sm:w-36 sm:h-24 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                <Disc3 className="w-9 h-9 text-blue-600 dark:text-blue-400" />
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-red-600 dark:text-red-400">
                  {t.music.providerYouTube}
                </span>
                {currentTrack.region_restricted && (
                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                    · {t.music.regionRestrictedBadge}
                  </span>
                )}
              </div>
              <h3 className="font-display text-xl font-semibold text-slate-950 dark:text-white truncate">
                {currentTrack.title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 truncate">
                {currentTrack.channel_title}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowYouTubeViewport(!showYouTubeViewport)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {showYouTubeViewport ? (
                    <>
                      <VideoOff className="w-3.5 h-3.5" />
                      <span>{t.music.hideVideo}</span>
                    </>
                  ) : (
                    <>
                      <Video className="w-3.5 h-3.5" />
                      <span>{t.music.showVideo}</span>
                    </>
                  )}
                </button>

                <a
                  href={currentTrack.url || getYouTubeWatchUrl(currentTrack.video_id)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{t.music.openOnYouTube}</span>
                </a>
              </div>
            </div>
          </div>

          {!isPlaying && !isBuffering && !playbackConfirmed && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.music.playbackSentNote}
            </p>
          )}

          {/* Seek Bar */}
          <div className="space-y-1.5">
            <input
              type="range"
              aria-label="Seek video position"
              min={0}
              max={Math.max(1000, durationMs || 1000)}
              value={Math.min(positionMs, Math.max(1000, durationMs || 1000))}
              onChange={(e) => seekToMs(Number(e.target.value))}
              disabled={durationMs <= 0}
              className="w-full accent-blue-600 cursor-pointer disabled:opacity-40"
            />
            <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              <span>{formatDurationMs(positionMs)}</span>
              <span>{formatDurationMs(durationMs)}</span>
            </div>
          </div>

          {/* Transport + Volume Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleShuffle}
                aria-label={t.music.shuffle}
                aria-pressed={shuffle}
                className={cn(
                  'w-10 h-10 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer',
                  shuffle
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                )}
              >
                <Shuffle className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={previousTrack}
                aria-label={t.music.previous}
                className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                aria-label={isPlaying ? t.music.pause : t.music.play}
                className="px-5 h-11 inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-sm font-semibold cursor-pointer"
              >
                {isPlaying && !isBuffering ? (
                  <>
                    <Pause className="w-4 h-4" />
                    <span>{t.music.pause}</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    <span>{t.music.play}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={nextTrack}
                aria-label={t.music.next}
                className="w-10 h-10 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={cycleRepeatMode}
                aria-label={t.music.repeat}
                title={`${t.music.repeat}: ${repeatMode}`}
                className={cn(
                  'w-10 h-10 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer',
                  repeatMode !== 'off'
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                )}
              >
                {repeatMode === 'one' ? (
                  <Repeat1 className="w-4 h-4" />
                ) : (
                  <Repeat className="w-4 h-4" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-2.5 min-w-[180px]">
              <button
                type="button"
                onClick={() => setVolumePercent(volume > 0 ? 0 : 80)}
                aria-label={t.music.volume}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                {volume === 0 ? (
                  <VolumeX className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
              <input
                type="range"
                aria-label={t.music.volume}
                min={0}
                max={100}
                value={volume}
                onChange={(e) => setVolumePercent(Number(e.target.value))}
                className="flex-1 accent-blue-600 cursor-pointer"
              />
              <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 w-9 text-right">
                {volume}%
              </span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
            {t.music.youtubeNote}
          </p>
        </div>
      )}
    </section>
  );
}
