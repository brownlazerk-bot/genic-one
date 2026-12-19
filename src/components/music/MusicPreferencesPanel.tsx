import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext';

export function MusicPreferencesPanel() {
  const { t } = useLanguage();
  const { overview, savePreferences } = useMusicPlayer();
  const prefs = overview?.preferences;

  const [defaultVolume, setDefaultVolume] = useState<number>(
    prefs?.default_volume ?? 80
  );
  const [autoplayQueue, setAutoplayQueue] = useState<boolean>(
    prefs?.autoplay_queue ?? true
  );
  const [mediaSessionEnabled, setMediaSessionEnabled] = useState<boolean>(
    prefs?.media_session_enabled ?? true
  );
  const [showMiniPlayer, setShowMiniPlayer] = useState<boolean>(
    prefs?.show_mini_player ?? true
  );
  const [showVideoByDefault, setShowVideoByDefault] = useState<boolean>(
    prefs?.show_video_by_default ?? true
  );
  const [voiceCommandsEnabled, setVoiceCommandsEnabled] = useState<boolean>(
    prefs?.voice_commands_enabled ?? false
  );

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await savePreferences({
        default_volume: defaultVolume,
        autoplay_queue: autoplayQueue,
        media_session_enabled: mediaSessionEnabled,
        show_mini_player: showMiniPlayer,
        show_video_by_default: showVideoByDefault,
        voice_commands_enabled: voiceCommandsEnabled,
      });
      setFeedback(t.settings.saveSuccess);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : t.settings.saveError);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-5 max-w-2xl"
    >
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="music-default-volume"
            className="text-sm font-medium text-slate-900 dark:text-slate-100"
          >
            {t.music.prefsDefaultVolume}
          </label>
          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
            {defaultVolume}%
          </span>
        </div>
        <input
          id="music-default-volume"
          type="range"
          min={0}
          max={100}
          value={defaultVolume}
          onChange={(e) => setDefaultVolume(Number(e.target.value))}
          className="w-full accent-blue-600 cursor-pointer"
        />
      </div>

      <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
        <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={autoplayQueue}
            onChange={(e) => setAutoplayQueue(e.target.checked)}
            className="w-4 h-4 rounded accent-blue-600"
          />
          <span>{t.music.prefsAutoplayQueue}</span>
        </label>

        <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={showVideoByDefault}
            onChange={(e) => setShowVideoByDefault(e.target.checked)}
            className="w-4 h-4 rounded accent-blue-600"
          />
          <span>{t.music.prefsShowVideoDefault}</span>
        </label>

        <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={mediaSessionEnabled}
            onChange={(e) => setMediaSessionEnabled(e.target.checked)}
            className="w-4 h-4 rounded accent-blue-600"
          />
          <span>{t.music.prefsMediaSession}</span>
        </label>

        <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={showMiniPlayer}
            onChange={(e) => setShowMiniPlayer(e.target.checked)}
            className="w-4 h-4 rounded accent-blue-600"
          />
          <span>{t.music.prefsMiniPlayer}</span>
        </label>

        <label className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            checked={voiceCommandsEnabled}
            onChange={(e) => setVoiceCommandsEnabled(e.target.checked)}
            className="w-4 h-4 rounded accent-blue-600"
          />
          <span>{t.music.prefsVoiceCommands}</span>
        </label>
      </div>

      {feedback && (
        <p className="text-xs font-medium text-blue-700 dark:text-blue-300">
          {feedback}
        </p>
      )}

      <button
        type="submit"
        disabled={saving}
        className="px-4 py-2.5 min-h-[42px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-sm font-medium cursor-pointer"
      >
        {saving ? t.common.saving : t.common.save}
      </button>
    </form>
  );
}
