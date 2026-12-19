import { Check, History, ListMusic, Pencil, Play, Plus, Trash2, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../hooks/useLanguage';
import { useMusicPlayer } from '../../contexts/MusicPlayerContext';
import { cn } from '../../utilities/cn';
import { formatDurationMs } from '../../utilities/musicFormat';

export function PlaylistsQueuePanel() {
  const { t } = useLanguage();
  const {
    overview,
    queue,
    recentTracks,
    currentIndex,
    playQueueIndex,
    playTrack,
    enqueueTrack,
    removeQueueIndex,
    clearQueue,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    removeFromPlaylist,
    playPlaylist,
  } = useMusicPlayer();

  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const playlists = overview?.playlists || [];

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || creating) return;
    setCreating(true);
    setFormErr(null);
    try {
      await createPlaylist(newName.trim(), newDesc.trim());
      setNewName('');
      setNewDesc('');
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Unable to create playlist.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Persistent Playback Queue */}
        <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ListMusic className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {t.music.queueTitle} ({queue.length})
              </h3>
            </div>
            {queue.length > 0 && (
              <button
                type="button"
                onClick={clearQueue}
                className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
              >
                {t.music.clearQueue}
              </button>
            )}
          </div>

          {queue.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
              {t.music.emptyQueue}
            </p>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
              {queue.map((track, idx) => {
                const active = idx === currentIndex;
                return (
                  <li
                    key={`${track.video_id}-${idx}`}
                    className={cn(
                      'py-2.5 flex items-center justify-between gap-3',
                      active && 'bg-blue-50/50 dark:bg-blue-950/20 -mx-2 px-2 rounded-lg'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => playQueueIndex(idx)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <Play
                        className={cn(
                          'w-3.5 h-3.5 shrink-0',
                          active
                            ? 'text-blue-600 dark:text-blue-400'
                            : 'text-slate-400'
                        )}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {track.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {track.channel_title} · {t.music.providerYouTube}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {track.duration_ms ? (
                        <span className="text-xs font-mono tabular-nums text-slate-400">
                          {formatDurationMs(track.duration_ms)}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => removeQueueIndex(idx)}
                        aria-label="Remove from queue"
                        className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* User GENIC YouTube Playlists */}
        <div className="space-y-6">
          <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.music.createPlaylistTitle}
            </h3>

            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={t.music.playlistNamePlaceholder}
                maxLength={120}
                required
                className="w-full px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
              />
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder={t.music.playlistDescLabel}
                maxLength={500}
                className="w-full px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
              />
              {formErr && <p className="text-xs text-red-600 dark:text-red-400">{formErr}</p>}
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 text-sm font-medium cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t.music.createPlaylistButton}</span>
              </button>
            </form>
          </section>

          <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.music.playlistsTitle} ({playlists.length})
            </h3>

            {playlists.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {t.music.emptyPlaylists}
              </p>
            ) : (
              <div className="space-y-4">
                {playlists.map((pl) => (
                  <div
                    key={pl.id}
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {editingId === pl.id ? (
                          <form
                            onSubmit={async (e) => {
                              e.preventDefault();
                              if (!editName.trim() || savingEdit) return;
                              setSavingEdit(true);
                              try {
                                await renamePlaylist(pl.id, editName.trim());
                                setEditingId(null);
                              } catch (err) {
                                setFormErr(
                                  err instanceof Error ? err.message : 'Unable to rename playlist.'
                                );
                              } finally {
                                setSavingEdit(false);
                              }
                            }}
                            className="flex items-center gap-1.5"
                          >
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              maxLength={120}
                              autoFocus
                              className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
                            />
                            <button
                              type="submit"
                              disabled={savingEdit || !editName.trim()}
                              aria-label="Save playlist name"
                              className="w-7 h-7 inline-flex items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-blue-600 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="Cancel rename"
                              className="w-7 h-7 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </form>
                        ) : (
                          <>
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {pl.name}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {pl.items.length} {t.music.trackCountLabel}
                              {pl.description ? ` · ${pl.description}` : ''}
                            </p>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {pl.items.length > 0 && editingId !== pl.id && (
                          <button
                            type="button"
                            onClick={() => playPlaylist(pl)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-xs font-medium cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>{t.music.play}</span>
                          </button>
                        )}
                        {editingId !== pl.id && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(pl.id);
                              setEditName(pl.name);
                            }}
                            aria-label="Rename playlist"
                            className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deletePlaylist(pl.id)}
                          aria-label="Delete playlist"
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {pl.items.length > 0 && (
                      <ul className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                        {pl.items.map((item, idx) => (
                          <li
                            key={item.id || `${item.video_id}-${idx}`}
                            className="py-1.5 flex items-center justify-between gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => playPlaylist(pl, idx)}
                              className="truncate text-left text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                            >
                              {item.title} — {item.channel_title}
                            </button>
                            {item.id && (
                              <button
                                type="button"
                                onClick={() => removeFromPlaylist(pl.id, item.id!)}
                                aria-label="Remove video"
                                className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 shrink-0 cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Recently Played */}
      <section className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-4">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.music.recentTitle} ({recentTracks.length})
          </h3>
        </div>

        {recentTracks.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t.music.emptyRecent}
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-800">
            {recentTracks.slice(0, 12).map((track, idx) => (
              <li
                key={`recent-${track.video_id}-${idx}`}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {track.thumbnail_url && (
                    <img
                      src={track.thumbnail_url}
                      alt={track.title}
                      className="w-12 h-9 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {track.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {track.channel_title}
                      {track.duration_ms ? ` · ${formatDurationMs(track.duration_ms)}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => playTrack(track)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-blue-600 text-xs font-medium cursor-pointer"
                  >
                    <Play className="w-3 h-3" />
                    <span>{t.music.play}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => enqueueTrack(track)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span className="hidden sm:inline">{t.music.queueAdd}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
