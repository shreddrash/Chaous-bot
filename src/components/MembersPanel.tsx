import React, { useMemo, useState } from 'react';
import {
  Bot,
  Check,
  RefreshCw,
  Save,
  Search,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import type {
  GuildScanResult,
  GuildSummary,
  OperationResult,
} from '../shared/types';

interface MembersPanelProps {
  guilds: GuildSummary[];
  selectedGuildId: string;
  onSelectGuild: (guildId: string) => void;
  scan: GuildScanResult | null;
  loadingScan: boolean;
  authenticated: boolean;
  botOnline: boolean;
  onScan: () => Promise<void>;
  onSaveSnapshot: (name: string) => Promise<void>;
  onChangeNames: (nickname: string, target: string) => Promise<OperationResult | null>;
  onSpawnAiMembers: (count: number) => Promise<void>;
  onClearAiMembers: () => Promise<number>;
}

type MemberFilter = 'all' | 'manageable' | 'nicknamed' | 'protected';

export function MembersPanel({
  guilds,
  selectedGuildId,
  onSelectGuild,
  scan,
  loadingScan,
  authenticated,
  botOnline,
  onScan,
  onSaveSnapshot,
  onChangeNames,
  onSpawnAiMembers,
  onClearAiMembers,
}: MembersPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<MemberFilter>('all');
  const [snapshotName, setSnapshotName] = useState('chaos');
  const [targetNickname, setTargetNickname] = useState('LEGEND FOR SAHP');
  const [aiCount, setAiCount] = useState(5);
  const [confirmMassChange, setConfirmMassChange] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const filteredMembers = useMemo(() => {
    if (!scan) return [];
    const q = searchQuery.trim().toLowerCase();
    return scan.members.filter((m) => {
      if (filter === 'manageable' && (!m.manageable || m.isBot)) return false;
      if (filter === 'nicknamed' && !m.nickname) return false;
      if (filter === 'protected' && m.manageable) return false;
      if (!q) return true;
      return (
        m.displayName.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        (m.nickname ?? '').toLowerCase().includes(q) ||
        m.userId.includes(q)
      );
    });
  }, [scan, searchQuery, filter]);

  async function handleScanClick() {
    setBusyAction('scan');
    setFeedback(null);
    try {
      await onScan();
      setFeedback({ type: 'success', text: 'Server member list scanned and updated.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Scan failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!snapshotName.trim()) {
      setFeedback({ type: 'error', text: 'Enter a snapshot name (e.g. chaos).' });
      return;
    }
    setBusyAction('save');
    setFeedback(null);
    try {
      await onSaveSnapshot(snapshotName.trim());
      setFeedback({
        type: 'success',
        text: `Saved all scanned member names under "${snapshotName.trim()}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save snapshot.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMassChange() {
    setBusyAction('change');
    setFeedback(null);
    setConfirmMassChange(false);
    try {
      const res = await onChangeNames(
        targetNickname.trim() || 'LEGEND FOR SAHP',
        'all'
      );
      if (res) {
        setFeedback({ type: 'success', text: res.summary });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Nickname update failed.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSpawnAi() {
    setBusyAction('ai-spawn');
    setFeedback(null);
    try {
      await onSpawnAiMembers(aiCount);
      setFeedback({
        type: 'success',
        text: `Added ${aiCount} harmless AI squad member(s) to the server roster.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to add AI members.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleClearAi() {
    setBusyAction('ai-clear');
    setFeedback(null);
    try {
      const removed = await onClearAiMembers();
      setFeedback({
        type: 'success',
        text: `Cleared ${removed} AI squad member(s) from the roster.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to clear AI members.',
      });
    } finally {
      setBusyAction(null);
    }
  }

  if (!authenticated) {
    return (
      <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-8 text-center space-y-2">
        <Users className="w-8 h-8 text-slate-500 mx-auto" />
        <h3 className="text-base font-semibold text-slate-100">
          Admin Unlock Required
        </h3>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          Unlock admin controls above to view connected Discord servers, scan member rosters, and run nickname updates.
        </p>
      </div>
    );
  }

  if (!botOnline) {
    return (
      <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-8 text-center space-y-2">
        <Users className="w-8 h-8 text-slate-500 mx-auto" />
        <h3 className="text-base font-semibold text-slate-100">
          Bot Offline
        </h3>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          Configure <code className="text-slate-200">DISCORD_TOKEN</code> in server secrets so CHAOS FAMILY can connect to Discord and scan your servers.
        </p>
      </div>
    );
  }

  if (guilds.length === 0) {
    return (
      <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-8 text-center space-y-2">
        <Users className="w-8 h-8 text-slate-500 mx-auto" />
        <h3 className="text-base font-semibold text-slate-100">
          No Servers Joined Yet
        </h3>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          Invite CHAOS FAMILY to your Discord server from the Overview tab, then return here to scan members and manage nicknames.
        </p>
      </div>
    );
  }

  const activeGuild = guilds.find((g) => g.id === selectedGuildId) ?? guilds[0];

  return (
    <div className="space-y-6">
      {/* Server selector and primary commands */}
      <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-5 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="guild-select" className="text-xs font-medium text-slate-400">
              Discord Server
            </label>
            <select
              id="guild-select"
              value={activeGuild.id}
              onChange={(e) => onSelectGuild(e.target.value)}
              className="px-3 py-2 text-sm bg-[#090d16] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-blue-500"
            >
              {guilds.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.memberCount} members)
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-400 tabular-nums">
              {activeGuild.canManageNicknames
                ? 'Manage Nicknames: Granted'
                : 'Missing Manage Nicknames permission'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleScanClick}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-4 h-4 ${busyAction === 'scan' ? 'animate-spin' : ''}`}
            />
            {busyAction === 'scan' ? 'Scanning...' : 'Scan All Members (/scan)'}
          </button>
        </div>

        {/* Save Snapshot & Mass Rename controls */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={handleSaveSubmit} className="space-y-2">
            <label
              htmlFor="snapshot-name-input"
              className="block text-xs font-medium text-slate-300"
            >
              Save Current Member Names (/save)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="snapshot-name-input"
                type="text"
                value={snapshotName}
                onChange={(e) => setSnapshotName(e.target.value)}
                placeholder="Snapshot name (e.g. chaos)"
                maxLength={64}
                className="flex-1 min-w-0 px-3 py-2 text-sm bg-[#090d16] border border-slate-700 rounded-md text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={busyAction !== null}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {busyAction === 'save' ? 'Saving...' : 'Save Snapshot'}
              </button>
            </div>
          </form>

          <div className="space-y-2">
            <label
              htmlFor="mass-nickname-input"
              className="block text-xs font-medium text-slate-300"
            >
              Change Everyone&apos;s Name (/change)
            </label>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                id="mass-nickname-input"
                type="text"
                value={targetNickname}
                onChange={(e) => setTargetNickname(e.target.value)}
                placeholder="LEGEND FOR SAHP"
                maxLength={32}
                className="flex-1 min-w-0 px-3 py-2 text-sm bg-[#090d16] border border-slate-700 rounded-md text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
              {!confirmMassChange ? (
                <button
                  type="button"
                  onClick={() => setConfirmMassChange(true)}
                  disabled={busyAction !== null}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-amber-600 hover:bg-amber-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  Apply to All
                </button>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleMassChange}
                    disabled={busyAction !== null}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-500 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    {busyAction === 'change' ? 'Updating...' : 'Confirm All'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmMassChange(false)}
                    className="px-3 py-2 text-sm font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Harmless AI Squad Generator (/start) */}
        <div className="border-t border-slate-800/80 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
              <Bot className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>AI Squad Members (/start)</span>
            </div>
            <p className="text-xs text-slate-400">
              Adds harmless AI-generated virtual squad members for testing /scan, /save, /change, and /oldname without touching real Discord accounts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              aria-label="Number of AI members"
              value={aiCount}
              onChange={(e) => setAiCount(Number(e.target.value))}
              className="px-2.5 py-2 text-xs bg-[#090d16] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-blue-500"
            >
              {[1, 3, 5, 10].map((n) => (
                <option key={n} value={n}>
                  {n} AI {n === 1 ? 'member' : 'members'}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleSpawnAi}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Bot className="w-3.5 h-3.5" />
              {busyAction === 'ai-spawn' ? 'Generating...' : 'Add AI Members'}
            </button>
            <button
              type="button"
              onClick={handleClearAi}
              disabled={busyAction !== null}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {busyAction === 'ai-clear' ? 'Clearing...' : 'Clear AI'}
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`px-4 py-2.5 rounded-md border text-xs ${
              feedback.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-300'
                : 'bg-red-950/40 border-red-800/70 text-red-300'
            }`}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Scanned Member Table */}
      <div className="border border-slate-800 bg-[#0f1623] rounded-lg overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-800">
          <div className="flex items-center gap-3 text-xs text-slate-400 tabular-nums">
            <span className="text-sm font-semibold text-slate-100">
              Scanned Roster
            </span>
            {scan && (
              <>
                <span aria-hidden="true">·</span>
                <span>{scan.totalMembers} total</span>
                <span aria-hidden="true">·</span>
                <span>{scan.manageableCount} manageable</span>
                <span aria-hidden="true">·</span>
                <span>
                  Last scan {new Date(scan.scannedAt).toLocaleTimeString()}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#090d16] rounded-md border border-slate-800">
              {(
                [
                  ['all', 'All'],
                  ['manageable', 'Manageable'],
                  ['nicknamed', 'Has Nickname'],
                  ['protected', 'Protected'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === key
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter members..."
                aria-label="Filter scanned members"
                className="pl-8 pr-3 py-1.5 text-xs bg-[#090d16] border border-slate-700 rounded-md text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500 w-44"
              />
            </div>
          </div>
        </div>

        {loadingScan ? (
          <div className="p-6 space-y-2.5">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="h-9 bg-slate-800/40 rounded animate-pulse"
              />
            ))}
          </div>
        ) : !scan ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm text-slate-300">
              No scan recorded for this server yet.
            </p>
            <p className="text-xs text-slate-500">
              Click &ldquo;Scan All Members (/scan)&rdquo; above or run{' '}
              <code className="text-slate-300">/scan</code> in Discord.
            </p>
          </div>
        ) : filteredMembers.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No members match your current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400 bg-[#0b101b]">
                  <th className="py-2.5 px-4 font-medium">Display Name</th>
                  <th className="py-2.5 px-4 font-medium">Username</th>
                  <th className="py-2.5 px-4 font-medium">Server Nickname</th>
                  <th className="py-2.5 px-4 font-medium">Highest Role</th>
                  <th className="py-2.5 px-4 font-medium text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredMembers.map((member) => (
                  <tr
                    key={member.userId}
                    className="hover:bg-slate-800/30 transition-colors h-10"
                  >
                    <td className="py-2 px-4 font-medium text-slate-100 whitespace-nowrap">
                      {member.displayName}
                    </td>
                    <td className="py-2 px-4 font-mono text-xs text-slate-400 whitespace-nowrap">
                      @{member.username}
                    </td>
                    <td className="py-2 px-4 text-slate-300 whitespace-nowrap">
                      {member.nickname ?? (
                        <span className="text-slate-500">Default</span>
                      )}
                    </td>
                    <td className="py-2 px-4 text-xs text-slate-400 whitespace-nowrap">
                      {member.highestRole}
                    </td>
                    <td className="py-2 px-4 text-right text-xs whitespace-nowrap">
                      {member.isBot ? (
                        <span className="text-slate-400">Bot</span>
                      ) : member.isAiVirtual ? (
                        <span className="text-blue-400">AI Squad</span>
                      ) : member.manageable ? (
                        <span className="text-emerald-400">Manageable</span>
                      ) : (
                        <span className="text-amber-400">Protected</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
