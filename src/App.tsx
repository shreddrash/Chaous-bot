import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  Shield,
  BadgeCheck,
} from 'lucide-react';
import { AdminAccessBar } from './components/AdminAccessBar';
import { CommandsPanel } from './components/CommandsPanel';
import { EmojisPanel } from './components/EmojisPanel';
import { MembersPanel } from './components/MembersPanel';
import { SnapshotsPanel } from './components/SnapshotsPanel';
import type {
  AuthStateResponse,
  BotStatusResponse,
  CommandActivityEntry,
  EmojiCatalogItem,
  EmojiDeleteResult,
  EmojiInstallResult,
  GuildScanResult,
  GuildSummary,
  LiveEmojiItem,
  NameSnapshot,
  OperationResult,
} from './shared/types';

type ActiveTab = 'overview' | 'members' | 'snapshots' | 'emojis' | 'commands';

interface CommandSpec {
  name: string;
  usage: string;
  description: string;
}

const DEFAULT_LOGO_URL =
  '/assets/aistudio/3B46B13F-343C-4A58-B1C6-F137E6519EC1_19c4602d.png';

function formatUptime(totalSeconds: number): string {
  if (totalSeconds <= 0) return '0m';
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [authState, setAuthState] = useState<AuthStateResponse>({
    configuredViaEnv: false,
    claimed: false,
    authenticated: false,
  });
  const [botStatus, setBotStatus] = useState<BotStatusResponse | null>(null);
  const [commands, setCommands] = useState<CommandSpec[]>([]);
  const [guilds, setGuilds] = useState<GuildSummary[]>([]);
  const [selectedGuildId, setSelectedGuildId] = useState<string>('');
  const [scan, setScan] = useState<GuildScanResult | null>(null);
  const [loadingScan, setLoadingScan] = useState(false);
  const [snapshots, setSnapshots] = useState<NameSnapshot[]>([]);
  const [activity, setActivity] = useState<CommandActivityEntry[]>([]);
  const [emojiCatalog, setEmojiCatalog] = useState<EmojiCatalogItem[]>([]);
  const [logoFailed, setLogoFailed] = useState(false);
  const [customClientId, setCustomClientId] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [busyGlobal, setBusyGlobal] = useState(false);

  const authHeaders = useCallback((): HeadersInit => {
    if (!sessionToken) return {};
    return { Authorization: `Bearer ${sessionToken}` };
  }, [sessionToken]);

  const loadPublicData = useCallback(async () => {
    try {
      const [statusRes, cmdRes, authRes, emojiRes] = await Promise.all([
        fetch('/api/bot/status'),
        fetch('/api/bot/commands'),
        fetch('/api/auth/state', { headers: authHeaders() }),
        fetch('/api/emojis/catalog'),
      ]);
      if (statusRes.ok) {
        const s = (await statusRes.json()) as BotStatusResponse;
        setBotStatus(s);
      }
      if (cmdRes.ok) {
        setCommands((await cmdRes.json()) as CommandSpec[]);
      }
      if (emojiRes.ok) {
        setEmojiCatalog((await emojiRes.json()) as EmojiCatalogItem[]);
      }
      if (authRes.ok) {
        const a = (await authRes.json()) as AuthStateResponse;
        setAuthState(a);
        if (!a.authenticated && sessionToken) {
          setSessionToken(null);
        }
      }
    } catch {
      // keep existing UI state on transient poll error
    }
  }, [authHeaders, sessionToken]);

  const loadProtectedData = useCallback(async () => {
    if (!sessionToken) return;
    try {
      const [guildsRes, snapsRes, actRes] = await Promise.all([
        fetch('/api/guilds', { headers: authHeaders() }),
        fetch('/api/snapshots', { headers: authHeaders() }),
        fetch('/api/activity', { headers: authHeaders() }),
      ]);
      if (guildsRes.ok) {
        const list = (await guildsRes.json()) as GuildSummary[];
        setGuilds(list);
        if (list.length > 0) {
          setSelectedGuildId((prev) =>
            list.some((g) => g.id === prev) ? prev : list[0].id
          );
        }
      }
      if (snapsRes.ok) {
        setSnapshots((await snapsRes.json()) as NameSnapshot[]);
      }
      if (actRes.ok) {
        setActivity((await actRes.json()) as CommandActivityEntry[]);
      }
    } catch {
      // ignore transient error
    }
  }, [authHeaders, sessionToken]);

  const loadGuildScan = useCallback(
    async (guildId: string) => {
      if (!sessionToken || !guildId) {
        setScan(null);
        return;
      }
      setLoadingScan(true);
      try {
        const res = await fetch(`/api/guilds/${guildId}/scan`, {
          headers: authHeaders(),
        });
        if (res.ok) {
          const data = (await res.json()) as GuildScanResult | null;
          setScan(data);
        }
      } finally {
        setLoadingScan(false);
      }
    },
    [authHeaders, sessionToken]
  );

  useEffect(() => {
    loadPublicData();
    const timer = setInterval(loadPublicData, 10000);
    return () => clearInterval(timer);
  }, [loadPublicData]);

  useEffect(() => {
    if (authState.authenticated && sessionToken) {
      loadProtectedData();
    } else {
      setGuilds([]);
      setSnapshots([]);
      setActivity([]);
      setScan(null);
    }
  }, [authState.authenticated, sessionToken, loadProtectedData]);

  useEffect(() => {
    if (authState.authenticated && selectedGuildId) {
      loadGuildScan(selectedGuildId);
    }
  }, [authState.authenticated, selectedGuildId, loadGuildScan]);

  function handleAuthenticated(token: string) {
    setSessionToken(token);
    setAuthState((prev) => ({
      ...prev,
      claimed: true,
      authenticated: true,
    }));
  }

  function handleLock() {
    setSessionToken(null);
    setAuthState((prev) => ({ ...prev, authenticated: false }));
  }

  async function handleScanGuild() {
    if (!selectedGuildId) return;
    const res = await fetch(`/api/guilds/${selectedGuildId}/scan`, {
      method: 'POST',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? 'Scan failed.');
    }
    setScan(data as GuildScanResult);
    await loadProtectedData();
  }

  async function handleSaveSnapshot(name: string) {
    if (!selectedGuildId) return;
    const res = await fetch(`/api/guilds/${selectedGuildId}/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      body: JSON.stringify({ name }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to save snapshot.');
    }
    await loadProtectedData();
    await loadGuildScan(selectedGuildId);
  }

  async function handleChangeNames(
    nickname: string,
    target: string
  ): Promise<OperationResult | null> {
    if (!selectedGuildId) return null;
    const res = await fetch(`/api/guilds/${selectedGuildId}/change`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      body: JSON.stringify({ nickname, target }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to change nicknames.');
    }
    await loadGuildScan(selectedGuildId);
    await loadProtectedData();
    return data as OperationResult;
  }

  async function handleSpawnAiMembers(count: number) {
    if (!selectedGuildId) return;
    const res = await fetch(`/api/guilds/${selectedGuildId}/ai-start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      body: JSON.stringify({ count }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to generate AI members.');
    }
    if (data.scan) {
      setScan(data.scan as GuildScanResult);
    } else {
      await loadGuildScan(selectedGuildId);
    }
    await loadProtectedData();
  }

  async function handleClearAiMembers(): Promise<number> {
    if (!selectedGuildId) return 0;
    const res = await fetch(`/api/guilds/${selectedGuildId}/ai-members`, {
      method: 'DELETE',
      headers: authHeaders(),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to clear AI members.');
    }
    setScan((prev) =>
      prev
        ? {
            ...prev,
            members: prev.members.filter((m) => !m.isAiVirtual),
            totalMembers: prev.members.filter((m) => !m.isAiVirtual).length,
          }
        : null
    );
    await loadProtectedData();
    return Number(data.removed ?? 0);
  }

  async function handleRestoreSnapshot(
    guildId: string,
    snapshotName: string
  ): Promise<OperationResult | null> {
    const res = await fetch(`/api/guilds/${guildId}/oldname`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      body: JSON.stringify({ name: snapshotName, target: 'all' }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? 'Restore failed.');
    }
    if (guildId === selectedGuildId) {
      await loadGuildScan(guildId);
    }
    await loadProtectedData();
    return data as OperationResult;
  }

  async function handleDeleteSnapshot(guildId: string, snapshotId: string) {
    const res = await fetch(
      `/api/snapshots/${guildId}/${encodeURIComponent(snapshotId)}`,
      {
        method: 'DELETE',
        headers: authHeaders(),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? 'Delete failed.');
    }
    await loadProtectedData();
  }

  async function handleSyncProfile() {
    setBusyGlobal(true);
    setSyncFeedback(null);
    try {
      const res = await fetch('/api/bot/sync-profile', {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) {
        setSyncFeedback(data.error ?? 'Profile sync failed.');
        return;
      }
      setSyncFeedback(data.message);
      await loadPublicData();
    } finally {
      setBusyGlobal(false);
    }
  }

  async function handleReconnect() {
    if (!authState.authenticated) {
      setSyncFeedback(
        'Unlock admin controls at the top of the page first, then click Start Bot.'
      );
      return;
    }
    setBusyGlobal(true);
    setSyncFeedback(null);
    try {
      const res = await fetch('/api/bot/reconnect', {
        method: 'POST',
        headers: authHeaders(),
      });
      const data = (await res.json()) as BotStatusResponse;
      if (res.ok) {
        setBotStatus(data);
        if (!data.configured) {
          setSyncFeedback(
            'DISCORD_TOKEN is not set in server Secrets yet. Open AI Studio Settings -> Secrets, add DISCORD_TOKEN, and restart or click Start Bot.'
          );
        } else if (data.online) {
          setSyncFeedback('CHAOS FAMILY bot is online 24/7.');
          await loadProtectedData();
        } else if (data.lastError) {
          setSyncFeedback(data.lastError);
        } else {
          setSyncFeedback('Connecting to Discord Gateway...');
        }
      }
    } finally {
      setBusyGlobal(false);
    }
  }

  async function handleInstallEmojis(
    guildId: string,
    category: string,
    limit: number
  ): Promise<EmojiInstallResult> {
    const res = await fetch(`/api/guilds/${guildId}/addemozy`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      body: JSON.stringify({ category, limit }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to install emojis.');
    }
    await loadProtectedData();
    return data as EmojiInstallResult;
  }

  async function handleInstallLivePack(
    guildId: string,
    pack: string,
    search: string,
    limit: number,
    items?: LiveEmojiItem[]
  ): Promise<EmojiInstallResult> {
    const res = await fetch(`/api/guilds/${guildId}/addemozy-live`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      body: JSON.stringify({ pack, search, limit, items }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to install live emoji pack.');
    }
    await loadProtectedData();
    return data as EmojiInstallResult;
  }

  async function handleDeleteAllEmojis(
    guildId: string,
    scope: 'all' | 'pack'
  ): Promise<EmojiDeleteResult> {
    const res = await fetch(
      `/api/guilds/${guildId}/emojis?scope=${encodeURIComponent(scope)}`,
      {
        method: 'DELETE',
        headers: authHeaders(),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to delete emojis.');
    }
    await loadProtectedData();
    return data as EmojiDeleteResult;
  }

  async function handleImportEmojiZip(
    guildId: string,
    file: File
  ): Promise<EmojiInstallResult> {
    const buffer = await file.arrayBuffer();
    const res = await fetch(`/api/guilds/${guildId}/emojis/import-zip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/zip',
        ...authHeaders(),
      },
      body: buffer,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? 'Failed to import ZIP pack.');
    }
    await loadProtectedData();
    return data as EmojiInstallResult;
  }

  const effectiveClientId =
    (/^\d{15,22}$/.test(customClientId.trim()) ? customClientId.trim() : null) ||
    botStatus?.clientId ||
    '1581200957453107354';

  const generatedInviteUrl =
    customClientId.trim() && /^\d{15,22}$/.test(customClientId.trim())
      ? `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(
          customClientId.trim()
        )}&permissions=1744849920&scope=bot%20applications.commands`
      : botStatus?.inviteUrl ||
        `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(
          effectiveClientId
        )}&permissions=1744849920&scope=bot%20applications.commands`;

  async function handleCopyInvite() {
    if (!generatedInviteUrl) return;
    try {
      await navigator.clipboard.writeText(generatedInviteUrl);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-200 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="border-b border-slate-800/90 bg-[#0b101b]">
        <div className="max-w-[1200px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-lg font-bold font-display tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            CHAOS FAMILY
          </button>

          <nav
            aria-label="Primary"
            className="flex items-center gap-6 overflow-x-auto text-sm font-medium"
          >
            {(
              [
                ['overview', 'Overview'],
                ['members', 'Members'],
                ['snapshots', 'Snapshots'],
                ['emojis', 'Emojis'],
                ['commands', 'Commands'],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  activeTab === tab
                    ? 'text-white border-blue-500'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <a
              href={generatedInviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              Invite Bot
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-6 py-8 space-y-6">
        {/* Inline Admin Access Control */}
        <AdminAccessBar
          authState={authState}
          onAuthenticated={handleAuthenticated}
          onLock={handleLock}
        />

        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Hero Bot Identity & Status */}
            <section className="border border-slate-800 bg-[#0f1623] rounded-lg p-6">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-center gap-5">
                  <div className="w-20 h-20 rounded-lg overflow-hidden border border-slate-700 bg-[#090d16] shrink-0 flex items-center justify-center">
                    {!logoFailed ? (
                      <img
                        src={botStatus?.localLogoUrl ?? DEFAULT_LOGO_URL}
                        alt="CHAOS FAMILY Discord bot logo"
                        referrerPolicy="no-referrer"
                        onError={() => setLogoFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Shield className="w-8 h-8 text-blue-400" />
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <h1 className="text-2xl font-bold font-display text-white tracking-tight">
                      {botStatus?.botName ?? 'CHAOS FAMILY'}
                    </h1>
                    <div className="flex flex-wrap items-center gap-2.5 text-sm text-slate-300">
                      <span>
                        Status: {botStatus?.presenceActivity ?? 'Online 24/7'}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span
                        className={
                          botStatus?.online
                            ? 'text-emerald-400 font-medium'
                            : botStatus?.lastError
                            ? 'text-red-400 font-medium'
                            : 'text-amber-400 font-medium'
                        }
                      >
                        {botStatus?.statusText ?? 'Checking bot status...'}
                      </span>
                    </div>
                    {botStatus?.botTag && (
                      <p className="text-xs font-mono text-slate-400">
                        {botStatus.botTag} · ID {botStatus.botId}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {authState.authenticated && botStatus?.online && (
                    <button
                      type="button"
                      disabled={busyGlobal}
                      onClick={handleSyncProfile}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BadgeCheck className="w-3.5 h-3.5 text-blue-400" />
                      Sync Name &amp; Logo to Discord
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyGlobal}
                    onClick={handleReconnect}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${busyGlobal ? 'animate-spin' : ''}`}
                    />
                    {botStatus?.online ? 'Reconnect Bot' : 'Start Bot'}
                  </button>
                </div>
              </div>

              {botStatus?.lastError && (
                <div
                  role="alert"
                  className="mt-5 px-4 py-3 rounded-md border border-amber-700/70 bg-amber-950/30 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <span>{botStatus.lastError}</span>
                  {botStatus.lastError.includes('Server Members Intent') && (
                    <a
                      href={`https://discord.com/developers/applications/${encodeURIComponent(
                        effectiveClientId
                      )}/bot`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-amber-600 hover:bg-amber-500 rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      Open Discord Bot Settings
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}

              {syncFeedback && (
                <div
                  role="status"
                  className="mt-5 px-4 py-3 rounded-md border border-blue-800/70 bg-blue-950/30 text-xs text-blue-200"
                >
                  {syncFeedback}
                </div>
              )}
            </section>

            {/* 4-Column Metric Strip */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-4 space-y-1">
                <p className="text-xs text-slate-400">Connected Servers</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-white">
                  {botStatus?.guildCount ?? 0}
                </p>
              </div>
              <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-4 space-y-1">
                <p className="text-xs text-slate-400">24/7 Session Uptime</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-white">
                  {formatUptime(botStatus?.uptimeSeconds ?? 0)}
                </p>
              </div>
              <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-4 space-y-1">
                <p className="text-xs text-slate-400">Discord Ping</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-white">
                  {botStatus?.pingMs !== null && botStatus?.pingMs !== undefined
                    ? `${botStatus.pingMs} ms`
                    : '—'}
                </p>
              </div>
              <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-4 space-y-1">
                <p className="text-xs text-slate-400">Slash Commands</p>
                <p className="text-2xl font-semibold font-mono tabular-nums text-white">
                  {commands.length || 2}
                </p>
              </div>
            </section>

            {/* Setup & Bot Invite Section */}
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-5 space-y-4">
                <h2 className="text-base font-semibold text-white">
                  Discord Bot Setup Checklist
                </h2>
                <ol className="space-y-3 text-xs text-slate-300 leading-relaxed">
                  <li>
                    <span className="font-semibold text-white">
                      1. Add Server Secrets:
                    </span>{' '}
                    Open Settings &rarr; Secrets in AI Studio and add{' '}
                    <code className="text-blue-300 font-mono">DISCORD_TOKEN</code>{' '}
                    and{' '}
                    <code className="text-blue-300 font-mono">
                      DISCORD_CLIENT_ID
                    </code>
                    . Keep your token and client secret strictly in server secrets.
                  </li>
                  <li>
                    <span className="font-semibold text-white">
                      2. Enable Server Members Intent:
                    </span>{' '}
                    In the Discord Developer Portal &rarr; Bot &rarr; Privileged
                    Gateway Intents, toggle{' '}
                    <span className="text-white font-medium">
                      Server Members Intent
                    </span>{' '}
                    ON so <code className="font-mono text-blue-300">/scan</code> and{' '}
                    <code className="font-mono text-blue-300">/save</code> can read
                    all members.
                  </li>
                  <li>
                    <span className="font-semibold text-white">
                      3. Role Hierarchy:
                    </span>{' '}
                    After inviting CHAOS FAMILY, move the bot&apos;s role above
                    member roles in Server Settings &rarr; Roles so{' '}
                    <code className="font-mono text-blue-300">/change</code> and{' '}
                    <code className="font-mono text-blue-300">/oldname</code> can
                    rename everyone.
                  </li>
                </ol>
              </div>

              <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-5 space-y-4">
                <h2 className="text-base font-semibold text-white">
                  Server Invite Link
                </h2>
                <p className="text-xs text-slate-400">
                  Grants <code className="text-slate-200">Manage Nicknames</code>{' '}
                  and <code className="text-slate-200">applications.commands</code>{' '}
                  automatically.
                </p>

                {!botStatus?.clientId && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="public-app-id"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Application / Client ID (Public)
                    </label>
                    <input
                      id="public-app-id"
                      type="text"
                      value={customClientId}
                      onChange={(e) => setCustomClientId(e.target.value)}
                      placeholder="e.g. 1581200957453107354"
                      className="w-full px-3 py-2 text-xs font-mono bg-[#090d16] border border-slate-700 rounded-md text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}

                {generatedInviteUrl ? (
                  <div className="space-y-3">
                    <div className="p-2.5 bg-[#090d16] border border-slate-800 rounded-md text-xs font-mono text-slate-300 break-all">
                      {generatedInviteUrl}
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <a
                        href={generatedInviteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        Add to Discord Server
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={handleCopyInvite}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {copiedInvite ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            Copied URL
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy Invite URL
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Enter your Application ID above or configure{' '}
                    <code className="text-slate-300">DISCORD_CLIENT_ID</code> in
                    server secrets to generate the invite link.
                  </p>
                )}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'members' && (
          <MembersPanel
            guilds={guilds}
            selectedGuildId={selectedGuildId}
            onSelectGuild={setSelectedGuildId}
            scan={scan}
            loadingScan={loadingScan}
            authenticated={authState.authenticated}
            botOnline={Boolean(botStatus?.online)}
            onScan={handleScanGuild}
            onSaveSnapshot={handleSaveSnapshot}
            onChangeNames={handleChangeNames}
            onSpawnAiMembers={handleSpawnAiMembers}
            onClearAiMembers={handleClearAiMembers}
          />
        )}

        {activeTab === 'snapshots' && (
          <SnapshotsPanel
            snapshots={snapshots}
            authenticated={authState.authenticated}
            botOnline={Boolean(botStatus?.online)}
            onRestoreSnapshot={handleRestoreSnapshot}
            onDeleteSnapshot={handleDeleteSnapshot}
          />
        )}

        {activeTab === 'emojis' && (
          <EmojisPanel
            catalog={emojiCatalog}
            guilds={guilds}
            selectedGuildId={selectedGuildId}
            onSelectGuild={setSelectedGuildId}
            authenticated={authState.authenticated}
            botOnline={Boolean(botStatus?.online)}
            onInstallEmojis={handleInstallEmojis}
            onInstallLivePack={handleInstallLivePack}
            onDeleteAllEmojis={handleDeleteAllEmojis}
            onImportEmojiZip={handleImportEmojiZip}
          />
        )}

        {activeTab === 'commands' && (
          <CommandsPanel
            commands={commands}
            activity={activity}
            authenticated={authState.authenticated}
          />
        )}
      </main>
    </div>
  );
}
