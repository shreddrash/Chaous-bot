import React, { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import type { CommandActivityEntry } from '../shared/types';

interface CommandSpec {
  name: string;
  usage: string;
  description: string;
}

interface CommandsPanelProps {
  commands: CommandSpec[];
  activity: CommandActivityEntry[];
  authenticated: boolean;
}

export function CommandsPanel({
  commands,
  activity,
  authenticated,
}: CommandsPanelProps) {
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  async function handleCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCmd(text);
      setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // ignore clipboard denial
    }
  }

  return (
    <div className="space-y-6">
      <div className="border border-slate-800 bg-[#0f1623] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">
            Registered Discord Slash Commands
          </h3>
          <span className="text-xs text-slate-400 tabular-nums">
            {commands.length} commands active per server
          </span>
        </div>

        <div className="divide-y divide-slate-800">
          {commands.map((cmd) => (
            <div
              key={cmd.name}
              className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <code className="text-sm font-semibold font-mono text-blue-400">
                    {cmd.name}
                  </code>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <code className="text-xs font-mono text-slate-300">
                    {cmd.usage}
                  </code>
                </div>
                <p className="text-xs text-slate-400 max-w-2xl">
                  {cmd.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => handleCopy(cmd.usage)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedCmd === cmd.usage ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy Command
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Real Command Execution History */}
      <div className="border border-slate-800 bg-[#0f1623] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-100">
            Recent Command Activity
          </h3>
          <span className="text-xs text-slate-400 tabular-nums">
            {authenticated ? `${activity.length} logged runs` : 'Admin locked'}
          </span>
        </div>

        {!authenticated ? (
          <div className="p-8 text-center text-xs text-slate-400">
            Unlock admin controls to view live command execution history.
          </div>
        ) : activity.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <Terminal className="w-6 h-6 text-slate-500 mx-auto" />
            <p className="text-sm text-slate-300">No commands recorded yet</p>
            <p className="text-xs text-slate-500">
              Run <code className="text-slate-300">/emozy add all</code> or{' '}
              <code className="text-slate-300">/emozy remove all</code> in Discord to see real execution records here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {activity.map((item) => (
              <div
                key={item.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono font-medium text-blue-400">
                      {item.command}
                    </code>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-200">{item.guildName}</span>
                    <span aria-hidden="true" className="text-slate-600">·</span>
                    <span className="text-slate-400">by {item.actor}</span>
                  </div>
                  <p className="text-slate-400">{item.summary}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  <span
                    className={
                      item.status === 'success'
                        ? 'text-emerald-400'
                        : item.status === 'warning'
                        ? 'text-amber-400'
                        : 'text-red-400'
                    }
                  >
                    {item.status === 'success'
                      ? 'Completed'
                      : item.status === 'warning'
                      ? 'Partial'
                      : 'Error'}
                  </span>
                  <span className="text-slate-500 font-mono">
                    {new Date(item.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
