import {
  AlertCircle,
  BookmarkPlus,
  Bot,
  Disc3,
  ExternalLink,
  History,
  Link2,
  ListMusic,
  Music2,
  Play,
  Plus,
  Search,
  Settings2,
  Speaker,
  X,
  Youtube,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { DeviceControlPanel } from '../components/music/DeviceControlPanel';
import { MusicPlayerPanel } from '../components/music/MusicPlayerPanel';
import { MusicPreferencesPanel } from '../components/music/MusicPreferencesPanel';
import { PlaylistsQueuePanel } from '../components/music/PlaylistsQueuePanel';
import { useMusicPlayer } from '../contexts/MusicPlayerContext';
import { useAuth } from '../hooks/useAuth';
import { useLanguage } from '../hooks/useLanguage';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { resolveYouTubeInput, searchYouTubeCatalog } from '../services/musicService';
import type { YouTubeTrack } from '../types/music';
import { cn } from '../utilities/cn';
import { formatDurationMs, getYouTubeWatchUrl } from '../utilities/musicFormat';

type MusicTab = 'home' | 'player' | 'playlists' | 'recent' | 'devices' | 'preferences';

export function MusicPage() {
  const { session } = useAuth();
  const { t } = useLanguage();
  const {
    overview,
    youtubeSearchConfigured,
    loadingOverview,
    migrationRequired,
    overviewError,
    playerError,
    clearPlayerError,
    currentTrack,
    recentTracks,
    isPlaying,
    playTrack,
    enqueueTrack,
    addToPlaylist,
  } = useMusicPlayer();

  const [activeTab, setActiveTab] = useState<MusicTab>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<YouTubeTrack[]>([]);

  const [directUrl, setDirectUrl] = useState('');
  const [resolvingUrl, setResolvingUrl] = useState(false);
  const [directUrlError, setDirectUrlError] = useState<string | null>(null);

  const [savingTrackId, setSavingTrackId] = useState<string | null>(null);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const token = session?.access_token || '';
  const playlists = overview?.playlists || [];

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q || !token || searching) return;

    // Resolve direct YouTube links or 11-character video IDs automatically
    if (/youtube\.com|youtu\.be/i.test(q) || /^[a-zA-Z0-9_-]{11}$/.test(q)) {
      setSearching(true);
      setHasSearched(true);
      setSearchError(null);
      setSavedFeedback(null);
      try {
        const track = await resolveYouTubeInput(token, q);
        setSearchResults([track]);
      } catch (err) {
        setSearchResults([]);
        setSearchError(
          err instanceof Error ? err.message : 'Unable to resolve YouTube link.'
        );
      } finally {
        setSearching(false);
      }
      return;
    }

    setSearching(true);
    setHasSearched(true);
    setSearchError(null);
    setSavedFeedback(null);

    try {
      const res = await searchYouTubeCatalog(token, q);
      setSearchResults(res.tracks);
    } catch (err) {
      setSearchResults([]);
      setSearchError(
        err instanceof Error ? err.message : 'Unable to search YouTube.'
      );
    } finally {
      setSearching(false);
    }
  };

  const handleResolveYouTubeUrl = async (e: FormEvent) => {
    e.preventDefault();
    const raw = directUrl.trim();
    if (!raw || !token || resolvingUrl) return;
    setResolvingUrl(true);
    setDirectUrlError(null);
    try {
      const track = await resolveYouTubeInput(token, raw);
      setDirectUrl('');
      await playTrack(track);
      setActiveTab('player');
    } catch (err) {
      setDirectUrlError(
        err instanceof Error ? err.message : 'Invalid YouTube URL or Video ID.'
      );
    } finally {
      setResolvingUrl(false);
    }
  };

  const handleSaveToPlaylist = async (playlistId: string, track: YouTubeTrack) => {
    if (!playlistId) return;
    setSavingTrackId(track.video_id);
    setSavedFeedback(null);
    try {
      await addToPlaylist(playlistId, track);
      const targetName = playlists.find((p) => p.id === playlistId)?.name || 'playlist';
      setSavedFeedback(`${t.music.addedToPlaylist} (${targetName})`);
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Unable to save video to playlist.'
      );
    } finally {
      setSavingTrackId(null);
    }
  };

  const tabs: Array<{ id: MusicTab; label: string; icon: typeof Music2 }> = [
    { id: 'home', label: t.music.tabHome, icon: Music2 },
    { id: 'player', label: t.music.tabPlayer, icon: Disc3 },
    { id: 'playlists', label: t.music.tabPlaylists, icon: ListMusic },
    { id: 'recent', label: t.music.tabRecent, icon: History },
    { id: 'devices', label: t.music.tabDevices, icon: Speaker },
    { id: 'preferences', label: t.music.tabPreferences, icon: Settings2 },
  ];

  return (
    <DashboardLayout pageTitle={t.music.pageTitle}>
      <div className="space-y-6">
        {/* Header */}
        <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-blue-700 dark:text-blue-400">
                GENIC <span aria-hidden="true">·</span> {t.music.phaseLabel}{' '}
                <span aria-hidden="true">·</span> {t.music.providerYouTube}
              </p>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-950 dark:text-white">
                {t.music.pageTitle}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 max-w-3xl leading-relaxed">
                {t.music.subtitle}
              </p>
            </div>

            {currentTrack && (
              <button
                type="button"
                onClick={() => setActiveTab('player')}
                className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-left max-w-xs cursor-pointer"
              >
                <Disc3
                  className={cn(
                    'w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400',
                    isPlaying && 'animate-spin'
                  )}
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {currentTrack.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {currentTrack.channel_title} · {t.music.providerYouTube}
                  </p>
                </div>
              </button>
            )}
          </div>

          {/* Section Tabs */}
          <nav
            aria-label="Music sections"
            className="flex flex-wrap gap-1.5 pt-3 border-t border-slate-200 dark:border-slate-800"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'inline-flex items-center gap-2 px-3.5 py-2 min-h-[38px] rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer',
                    selected
                      ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </section>

        {/* Configuration / Migration / Error Notices */}
        {!loadingOverview && !youtubeSearchConfigured && (
          <div
            role="status"
            className="p-4 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-3 text-sm text-amber-900 dark:text-amber-200"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">{t.music.apiKeyMissingTitle}</p>
              <p className="text-xs leading-relaxed">{t.music.apiKeyMissingDesc}</p>
            </div>
          </div>
        )}

        {migrationRequired && (
          <div
            role="alert"
            className="p-4 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-3 text-sm text-amber-900 dark:text-amber-200"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">{t.music.migrationRequiredTitle}</p>
              <p className="text-xs leading-relaxed">
                {overviewError || t.music.migrationRequiredBody}
              </p>
            </div>
          </div>
        )}

        {!migrationRequired && overviewError && (
          <div
            role="alert"
            className="p-4 rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 flex items-start gap-3 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{overviewError}</span>
          </div>
        )}

        {playerError && (
          <div
            role="alert"
            className="p-4 rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/30 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{playerError}</span>
            </div>
            <button
              type="button"
              onClick={clearPlayerError}
              aria-label={t.common.cancel}
              className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/40 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {loadingOverview && !overview ? (
          <div className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm text-slate-500 dark:text-slate-400">
            {t.common.loading}
          </div>
        ) : (
          <>
            {activeTab === 'home' && (
              <div className="space-y-6">
                {/* YouTube Search & Direct Play */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <section className="lg:col-span-2 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
                    <div className="flex items-center gap-2">
                      <Youtube className="w-4 h-4 text-red-600 dark:text-red-400" />
                      <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {t.music.searchButton}
                      </h3>
                    </div>

                    <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
                      <div className="relative flex-1">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={t.music.searchPlaceholder}
                          aria-label={t.music.searchPlaceholder}
                          className="w-full pl-10 pr-3.5 py-2.5 min-h-[42px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={searching || !searchQuery.trim()}
                        className="px-5 py-2.5 min-h-[42px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-sm font-medium cursor-pointer shrink-0"
                      >
                        {searching ? t.music.searching : t.music.searchButton}
                      </button>
                    </form>

                    {searchError && (
                      <p className="text-xs text-red-600 dark:text-red-400">{searchError}</p>
                    )}
                    {savedFeedback && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-400">
                        {savedFeedback}
                      </p>
                    )}

                    {hasSearched && !searching && !searchError && searchResults.length === 0 && (
                      <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                        {t.music.noSearchResults}
                      </p>
                    )}

                    {searchResults.length > 0 && (
                      <ul className="divide-y divide-slate-200 dark:divide-slate-800 pt-2">
                        {searchResults.map((track) => (
                          <li
                            key={track.video_id}
                            className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              {track.thumbnail_url ? (
                                <img
                                  src={track.thumbnail_url}
                                  alt={track.title}
                                  className="w-16 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                                />
                              ) : (
                                <div className="w-16 h-12 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                                  <Music2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {track.title}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {track.channel_title}
                                  {track.duration_ms
                                    ? ` · ${formatDurationMs(track.duration_ms)}`
                                    : ''}
                                  {track.region_restricted
                                    ? ` · ${t.music.regionRestrictedBadge}`
                                    : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => playTrack(track, searchResults)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-xs font-medium cursor-pointer"
                              >
                                <Play className="w-3.5 h-3.5" />
                                <span>{t.music.play}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => enqueueTrack(track)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>{t.music.queueAdd}</span>
                              </button>

                              {playlists.length > 0 && (
                                <label className="inline-flex items-center gap-1 text-xs">
                                  <BookmarkPlus className="w-3.5 h-3.5 text-slate-400" />
                                  <select
                                    aria-label={t.music.addToPlaylistLabel}
                                    disabled={savingTrackId === track.video_id}
                                    value=""
                                    onChange={(e) =>
                                      handleSaveToPlaylist(e.target.value, track)
                                    }
                                    className="px-2 py-1 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                                  >
                                    <option value="">{t.music.addToPlaylistLabel}</option>
                                    {playlists.map((pl) => (
                                      <option key={pl.id} value={pl.id}>
                                        {pl.name}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              )}

                              <a
                                href={track.url || getYouTubeWatchUrl(track.video_id)}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={t.music.openOnYouTube}
                                title={t.music.openOnYouTube}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}

                    <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                      {t.music.youtubeNote}
                    </p>
                  </section>

                  {/* Direct YouTube URL Loader + AI Assistant Prompts */}
                  <div className="space-y-6">
                    <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
                      <div className="flex items-center gap-2">
                        <Link2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {t.music.directUrlLabel}
                        </h3>
                      </div>

                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {t.music.directUrlFallbackNote}
                      </p>

                      <form onSubmit={handleResolveYouTubeUrl} className="space-y-2.5">
                        <input
                          type="text"
                          value={directUrl}
                          onChange={(e) => setDirectUrl(e.target.value)}
                          placeholder={t.music.directUrlPlaceholder}
                          aria-label={t.music.directUrlLabel}
                          className="w-full px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                        />
                        {directUrlError && (
                          <p className="text-xs text-red-600 dark:text-red-400">
                            {directUrlError}
                          </p>
                        )}
                        <button
                          type="submit"
                          disabled={resolvingUrl || !directUrl.trim()}
                          className="w-full px-4 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-sm font-medium cursor-pointer"
                        >
                          {resolvingUrl ? t.common.loading : t.music.loadUrlButton}
                        </button>
                      </form>
                    </section>

                    <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3">
                      <div className="flex items-center gap-2">
                        <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {t.music.aiMusicPromptTitle}
                        </h3>
                      </div>

                      <div className="space-y-2">
                        {[
                          t.music.aiMusicPrompt1,
                          t.music.aiMusicPrompt2,
                          t.music.aiMusicPrompt3,
                        ].map((prompt) => (
                          <Link
                            key={prompt}
                            to={`/app/assistant?prompt=${encodeURIComponent(prompt)}`}
                            className="block p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-600 text-xs text-slate-700 dark:text-slate-300 transition-colors"
                          >
                            &ldquo;{prompt}&rdquo;
                          </Link>
                        ))}
                      </div>
                    </section>
                  </div>
                </div>

                {/* Compact Embedded Player Summary */}
                <MusicPlayerPanel />
              </div>
            )}

            {activeTab === 'player' && <MusicPlayerPanel />}
            {activeTab === 'playlists' && <PlaylistsQueuePanel />}

            {activeTab === 'recent' && (
              <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    {t.music.recentTitle} ({recentTracks.length})
                  </h3>
                </div>

                {recentTracks.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 py-8 text-center">
                    {t.music.emptyRecent}
                  </p>
                ) : (
                  <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                    {recentTracks.map((track, idx) => (
                      <li
                        key={`recent-tab-${track.video_id}-${idx}`}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {track.thumbnail_url ? (
                            <img
                              src={track.thumbnail_url}
                              alt={track.title}
                              className="w-16 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-16 h-12 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                              <Music2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {track.title}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {track.channel_title}
                              {track.duration_ms
                                ? ` · ${formatDurationMs(track.duration_ms)}`
                                : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => playTrack(track)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-xs font-medium cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>{t.music.play}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => enqueueTrack(track)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>{t.music.queueAdd}</span>
                          </button>
                          <a
                            href={track.url || getYouTubeWatchUrl(track.video_id)}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={t.music.openOnYouTube}
                            title={t.music.openOnYouTube}
                            className="w-8 h-8 inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {activeTab === 'devices' && <DeviceControlPanel />}
            {activeTab === 'preferences' && <MusicPreferencesPanel />}
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
