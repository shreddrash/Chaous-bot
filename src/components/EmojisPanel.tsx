import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderArchive,
  Plus,
  Search,
  SmilePlus,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  EmojiCatalogItem,
  EmojiDeleteResult,
  EmojiInstallResult,
  GuildSummary,
  LiveEmojiItem,
} from '../shared/types';

interface EmojisPanelProps {
  catalog: EmojiCatalogItem[];
  guilds: GuildSummary[];
  selectedGuildId: string;
  onSelectGuild: (guildId: string) => void;
  authenticated: boolean;
  botOnline: boolean;
  onInstallEmojis: (
    guildId: string,
    category: string,
    limit: number
  ) => Promise<EmojiInstallResult>;
  onInstallLivePack: (
    guildId: string,
    pack: string,
    search: string,
    limit: number,
    items?: LiveEmojiItem[]
  ) => Promise<EmojiInstallResult>;
  onDeleteAllEmojis: (
    guildId: string,
    scope: 'all' | 'pack'
  ) => Promise<EmojiDeleteResult>;
  onImportEmojiZip: (
    guildId: string,
    file: File
  ) => Promise<EmojiInstallResult>;
}

const BUILTIN_CATEGORIES = [
  { id: 'all', label: 'All Built-in' },
  { id: 'chaos', label: 'CHAOS & Logo' },
  { id: 'crazy', label: 'Crazy Pack' },
  { id: 'kid', label: 'Kid / Cute' },
  { id: 'dump', label: 'Dump / Meme' },
  { id: 'edgy', label: 'Edgy / Savage' },
  { id: 'gaming', label: 'Gaming' },
] as const;

const LIVE_PACKS = [
  { id: 'all', label: 'All Crazy + GIF Mix' },
  { id: 'gif', label: 'Animated GIFs Only' },
  { id: 'crazy', label: 'Crazy / Savage' },
  { id: 'pepe', label: 'Pepe' },
  { id: 'cat', label: 'Cats' },
  { id: 'meme', label: 'Top Memes' },
  { id: 'anime', label: 'Anime' },
  { id: 'gaming', label: 'Gaming' },
] as const;

export function EmojisPanel({
  catalog,
  guilds,
  selectedGuildId,
  onSelectGuild,
  authenticated,
  botOnline,
  onInstallEmojis,
  onInstallLivePack,
  onDeleteAllEmojis,
  onImportEmojiZip,
}: EmojisPanelProps) {
  const [sourceMode, setSourceMode] = useState<'live' | 'builtin'>('live');
  const [builtinCategory, setBuiltinCategory] = useState<string>('all');
  const [livePack, setLivePack] = useState<string>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const [activeSearch, setActiveSearch] = useState<string>('');
  const [liveItems, setLiveItems] = useState<LiveEmojiItem[]>([]);
  const [loadingLive, setLoadingLive] = useState<boolean>(false);

  const [limit, setLimit] = useState<number>(250);
  const [installing, setInstalling] = useState(false);
  const [addingSingleId, setAddingSingleId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [importingZip, setImportingZip] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    counts?: {
      added: number;
      failed: number;
      skippedExisting: number;
      availableSlotsBefore: number;
    };
  } | null>(null);

  const loadLivePack = useCallback(async (pack: string, search: string) => {
    setLoadingLive(true);
    try {
      const params = new URLSearchParams({ pack });
      if (search.trim()) {
        params.set('search', search.trim());
      }
      const res = await fetch(`/api/emojis/live?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { items?: LiveEmojiItem[] };
        setLiveItems(Array.isArray(data.items) ? data.items : []);
      }
    } catch {
      // keep existing items
    } finally {
      setLoadingLive(false);
    }
  }, []);

  useEffect(() => {
    if (sourceMode === 'live') {
      loadLivePack(livePack, activeSearch);
    }
  }, [sourceMode, livePack, activeSearch, loadLivePack]);

  const filteredBuiltin = useMemo(() => {
    if (builtinCategory === 'all') return catalog;
    return catalog.filter((item) => item.category === builtinCategory);
  }, [catalog, builtinCategory]);

  const activeGuild = guilds.find((g) => g.id === selectedGuildId) ?? guilds[0];

  async function handleInstall() {
    if (!activeGuild) return;
    setInstalling(true);
    setFeedback(null);
    setConfirmDeleteOpen(false);
    try {
      const res =
        sourceMode === 'live'
          ? await onInstallLivePack(
              activeGuild.id,
              livePack,
              activeSearch,
              limit,
              liveItems.length > 0 ? liveItems : undefined
            )
          : await onInstallEmojis(activeGuild.id, builtinCategory, limit);
      setFeedback({
        type: res.added === 0 && res.failed > 0 ? 'error' : 'success',
        text: res.summary,
        counts: {
          added: res.added,
          failed: res.failed,
          skippedExisting: res.skippedExisting,
          availableSlotsBefore: res.availableSlotsBefore,
        },
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to install emojis into Discord server.',
      });
    } finally {
      setInstalling(false);
    }
  }

  async function handleInstallSingleLive(item: LiveEmojiItem) {
    if (!activeGuild) return;
    setAddingSingleId(item.id);
    setFeedback(null);
    try {
      const res = await onInstallLivePack(
        activeGuild.id,
        livePack,
        '',
        1,
        [item]
      );
      setFeedback({
        type: res.added === 0 ? 'error' : 'success',
        text: res.summary,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : `Failed to add :${item.name}:`,
      });
    } finally {
      setAddingSingleId(null);
    }
  }

  async function handleConfirmDelete(scope: 'all' | 'pack') {
    if (!activeGuild) return;
    setDeleting(true);
    setFeedback(null);
    try {
      const res = await onDeleteAllEmojis(activeGuild.id, scope);
      setFeedback({ type: 'success', text: res.summary });
      setConfirmDeleteOpen(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to delete emojis from Discord server.',
      });
    } finally {
      setDeleting(false);
    }
  }

  async function handleZipSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeGuild) return;
    setImportingZip(true);
    setFeedback(null);
    setConfirmDeleteOpen(false);
    try {
      const res = await onImportEmojiZip(activeGuild.id, file);
      setFeedback({ type: 'success', text: res.summary });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to import ZIP emoji pack.',
      });
    } finally {
      setImportingZip(false);
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setActiveSearch(searchInput.trim());
  }

  const busy = installing || deleting || importingZip || Boolean(addingSingleId);

  return (
    <div className="space-y-6">
      <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">
              Server Emojis (/emozy add all &amp; /emozy remove all)
            </h2>
            <p className="text-xs text-slate-400">
              Live crazy animated GIFs + unique meme PNGs + CHAOS Family logo packs (Discord allows 50 static + 50 animated GIFs on unboosted servers, up to 250 each on Boost Lv3).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {authenticated && botOnline && guilds.length > 0 && (
              <>
                <select
                  aria-label="Target Discord server"
                  value={activeGuild?.id ?? ''}
                  onChange={(e) => onSelectGuild(e.target.value)}
                  className="px-3 py-2 text-xs bg-[#090d16] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  {guilds.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Max emojis to add"
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="px-3 py-2 text-xs bg-[#090d16] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-blue-500"
                >
                  <option value={25}>Up to 25</option>
                  <option value={50}>Up to 50</option>
                  <option value={100}>Up to 100 (Static + GIF)</option>
                  <option value={250}>Add All (up to 250)</option>
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleInstall}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {installing ? 'Uploading Emojis...' : 'Add All to Server'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDeleteOpen((prev) => !prev)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-red-300 bg-red-950/40 hover:bg-red-900/50 border border-red-800/70 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove All Emojis
                </button>
              </>
            )}
          </div>
        </div>

        {confirmDeleteOpen && authenticated && botOnline && activeGuild && (
          <div className="p-4 rounded-md border border-red-800/70 bg-red-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-red-200">
              Remove ALL custom emojis from <strong>{activeGuild.name}</strong> (including ones you added earlier)?
            </p>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={deleting}
                onClick={() => handleConfirmDelete('all')}
                className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 hover:bg-red-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {deleting ? 'Removing...' : 'Confirm Remove ALL'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Custom ZIP Pack Importer */}
        <div className="pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium text-slate-200">
              Upload Extra .zip Pack
            </p>
            <p className="text-xs text-slate-400">
              Have another emoji pack <code className="text-slate-300">.zip</code> file? Upload it directly here to install every PNG, GIF, JPG, or WebP inside.
            </p>
          </div>

          {authenticated && botOnline && guilds.length > 0 && (
            <div className="shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed"
                onChange={handleZipSelected}
                className="hidden"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FolderArchive className="w-3.5 h-3.5 text-blue-400" />
                {importingZip ? 'Importing ZIP Pack...' : 'Upload Pack .zip'}
              </button>
            </div>
          )}
        </div>

        {!authenticated && (
          <p className="text-xs text-slate-400">
            Unlock admin controls above to install or remove emojis from this dashboard, or run{' '}
            <code className="font-mono text-blue-300">/emozy add all</code> and{' '}
            <code className="font-mono text-blue-300">/emozy remove all</code> inside your Discord server.
          </p>
        )}

        {feedback && (
          <div
            role="status"
            className={`px-4 py-3 rounded-md border text-xs space-y-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-300'
                : 'bg-red-950/40 border-red-800/70 text-red-300'
            }`}
          >
            {feedback.counts && (
              <div className="flex flex-wrap items-center gap-4 font-medium">
                <span>Added (Success): {feedback.counts.added}</span>
                <span>Failed: {feedback.counts.failed}</span>
                <span>Already Existed: {feedback.counts.skippedExisting}</span>
                <span>Free Slots Before: {feedback.counts.availableSlotsBefore}</span>
              </div>
            )}
            <div>{feedback.text}</div>
          </div>
        )}
      </div>

      {/* Pack Switcher + Browser */}
      <div className="border border-slate-800 bg-[#0f1623] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#090d16] rounded-md border border-slate-800 overflow-x-auto">
              <button
                type="button"
                onClick={() => setSourceMode('live')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sourceMode === 'live'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Live Crazy &amp; GIF Packs
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('builtin')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sourceMode === 'builtin'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                CHAOS &amp; Built-in ({catalog.length})
              </button>
            </div>

            {sourceMode === 'live' && (
              <form
                onSubmit={handleSearchSubmit}
                className="flex items-center gap-2"
              >
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search pepe, cat, gta, skull..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-[#090d16] border border-slate-700 rounded-md text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 w-52"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Search
                </button>
                {activeSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setActiveSearch('');
                    }}
                    className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </form>
            )}
          </div>

          <span className="text-xs text-slate-400 tabular-nums whitespace-nowrap">
            {sourceMode === 'live'
              ? loadingLive
                ? 'Loading live emojis...'
                : `${liveItems.length} PNG & GIF emojis ready`
              : `${filteredBuiltin.length} CHAOS PNGs in pack`}
          </span>
        </div>

        {/* Sub-category strip */}
        <div className="px-5 py-2.5 border-b border-slate-800/80 bg-[#0b101b] flex items-center gap-1.5 overflow-x-auto">
          {sourceMode === 'live' ? (
            LIVE_PACKS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setActiveSearch('');
                  setSearchInput('');
                  setLivePack(p.id);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  livePack === p.id && !activeSearch
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))
          ) : (
            BUILTIN_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setBuiltinCategory(c.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  builtinCategory === c.id
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {c.label}
              </button>
            ))
          )}
        </div>

        {/* Grid */}
        {sourceMode === 'live' ? (
          loadingLive && liveItems.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <SmilePlus className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300">
                Fetching live PNG and animated GIF emoji packs...
              </p>
            </div>
          ) : liveItems.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <SmilePlus className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-sm text-slate-300">
                No matching emojis found for that search.
              </p>
            </div>
          ) : (
            <div className="p-5 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
              {liveItems.map((item) => (
                <div
                  key={item.id}
                  className="border border-slate-800/90 bg-[#090d16] rounded-md p-2.5 flex flex-col items-center text-center gap-2"
                >
                  <img
                    src={item.imageUrl}
                    alt={item.label}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded object-contain"
                  />
                  <div className="w-full min-w-0">
                    <p className="text-[11px] font-medium text-slate-200 truncate">
                      {item.label}
                    </p>
                    <p className="text-[10px] font-mono text-slate-500 truncate">
                      {item.animated ? 'GIF' : 'PNG'} · :{item.name}:
                    </p>
                  </div>
                  {authenticated && botOnline && activeGuild && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleInstallSingleLive(item)}
                      className="w-full inline-flex items-center justify-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-200 bg-slate-800 hover:bg-blue-600 hover:text-white disabled:opacity-50 rounded transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      {addingSingleId === item.id ? 'Adding...' : 'Add'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )
        ) : filteredBuiltin.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <SmilePlus className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-300">Loading emoji catalog...</p>
          </div>
        ) : (
          <div className="p-5 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
            {filteredBuiltin.map((item) => (
              <div
                key={item.name}
                className="border border-slate-800/90 bg-[#090d16] rounded-md p-2.5 flex flex-col items-center text-center gap-2"
              >
                <img
                  src={`/api/emojis/preview/${encodeURIComponent(item.name)}`}
                  alt={item.label}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded object-contain"
                />
                <div className="w-full min-w-0">
                  <p className="text-[11px] font-medium text-slate-200 truncate">
                    {item.label}
                  </p>
                  <p className="text-[10px] font-mono text-slate-500 truncate">
                    :{item.name}:
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
