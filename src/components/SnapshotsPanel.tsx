import React, { useState } from 'react';
import { Archive, ChevronDown, ChevronUp, RotateCcw, Trash2 } from 'lucide-react';
import type { NameSnapshot, OperationResult } from '../shared/types';

interface SnapshotsPanelProps {
  snapshots: NameSnapshot[];
  authenticated: boolean;
  botOnline: boolean;
  onRestoreSnapshot: (
    guildId: string,
    snapshotName: string
  ) => Promise<OperationResult | null>;
  onDeleteSnapshot: (guildId: string, snapshotId: string) => Promise<void>;
}

export function SnapshotsPanel({
  snapshots,
  authenticated,
  botOnline,
  onRestoreSnapshot,
  onDeleteSnapshot,
}: SnapshotsPanelProps) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  async function handleRestore(snap: NameSnapshot) {
    const key = `${snap.guildId}:${snap.id}`;
    setBusyKey(key);
    setConfirmKey(null);
    setFeedback(null);
    try {
      const res = await onRestoreSnapshot(snap.guildId, snap.name);
      if (res) {
        setFeedback({ type: 'success', text: res.summary });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Restore failed.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDelete(snap: NameSnapshot) {
    const key = `${snap.guildId}:${snap.id}`;
    setBusyKey(key);
    setFeedback(null);
    try {
      await onDeleteSnapshot(snap.guildId, snap.id);
      setFeedback({
        type: 'success',
        text: `Deleted snapshot "${snap.name}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Delete failed.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  if (!authenticated) {
    return (
      <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-8 text-center space-y-2">
        <Archive className="w-8 h-8 text-slate-500 mx-auto" />
        <h3 className="text-base font-semibold text-slate-100">
          Admin Unlock Required
        </h3>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          Unlock admin controls above to view saved nickname snapshots and restore previous server names.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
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

      {snapshots.length === 0 ? (
        <div className="border border-slate-800 bg-[#0f1623] rounded-lg p-10 text-center space-y-2">
          <Archive className="w-8 h-8 text-slate-500 mx-auto" />
          <h3 className="text-base font-semibold text-slate-100">
            No Saved Name Snapshots Yet
          </h3>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Run <code className="text-slate-200">/save name:chaos</code> in Discord or save a snapshot from the Server Members tab before renaming everyone.
          </p>
        </div>
      ) : (
        <div className="border border-slate-800 bg-[#0f1623] rounded-lg divide-y divide-slate-800">
          {snapshots.map((snap) => {
            const key = `${snap.guildId}:${snap.id}`;
            const isExpanded = expandedKey === key;
            const isConfirming = confirmKey === key;
            const isBusy = busyKey === key;

            return (
              <div key={key} className="p-5 space-y-3">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-base font-semibold text-slate-100">
                        {snap.name}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-xs text-slate-400">
                        {snap.guildName}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="text-xs text-slate-400 tabular-nums">
                        {snap.memberCount} members
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                      <span>Saved by {snap.createdBy}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {new Date(snap.updatedAt).toLocaleString()}
                      </span>
                      <span aria-hidden="true">·</span>
                      <code className="text-slate-400 font-mono">
                        /oldname name:{snap.name} target:all
                      </code>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedKey(isExpanded ? null : key)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          Hide Names
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          Preview Names
                        </>
                      )}
                    </button>

                    {!isConfirming ? (
                      <button
                        type="button"
                        disabled={!botOnline || isBusy}
                        onClick={() => setConfirmKey(key)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore All (/oldname)
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRestore(snap)}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {isBusy ? 'Restoring...' : 'Confirm Restore'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmKey(null)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(snap)}
                      aria-label={`Delete snapshot ${snap.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-400 hover:text-red-300 bg-slate-900 hover:bg-red-950/40 border border-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-800/80 pt-3 max-h-64 overflow-y-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="text-slate-400 border-b border-slate-800">
                          <th className="py-1.5 pr-4 font-medium">Username</th>
                          <th className="py-1.5 pr-4 font-medium">
                            Saved Display Name
                          </th>
                          <th className="py-1.5 font-medium">
                            Saved Nickname
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/50">
                        {snap.members.map((m) => (
                          <tr key={m.userId} className="h-8">
                            <td className="py-1 pr-4 font-mono text-slate-400">
                              @{m.username}
                            </td>
                            <td className="py-1 pr-4 text-slate-200">
                              {m.displayName}
                            </td>
                            <td className="py-1 text-slate-400">
                              {m.previousNickname ?? (
                                <span className="text-slate-600">
                                  Default (none)
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
