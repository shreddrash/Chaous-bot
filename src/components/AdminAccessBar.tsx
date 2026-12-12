import React, { useState } from 'react';
import { KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { AuthStateResponse } from '../shared/types';

interface AdminAccessBarProps {
  authState: AuthStateResponse;
  onAuthenticated: (token: string) => void;
  onLock: () => void;
}

export function AdminAccessBar({
  authState,
  onAuthenticated,
  onLock,
}: AdminAccessBarProps) {
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (authState.authenticated) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-4 border border-slate-800 bg-[#0f1623] px-5 py-3.5 rounded-lg">
        <div className="flex items-center gap-3 text-sm text-slate-300">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Admin controls unlocked for this session</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="text-xs text-slate-400">
            {authState.configuredViaEnv
              ? 'Verified via server secret'
              : 'Verified via claimed admin passcode'}
          </span>
        </div>
        <button
          type="button"
          onClick={onLock}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5" />
          Lock Controls
        </button>
      </div>
    );
  }

  const isClaimMode = !authState.claimed;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!passcode.trim()) {
      setError('Enter an admin passcode.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const endpoint = isClaimMode ? '/api/auth/claim' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setError(data.error ?? 'Authentication failed.');
        return;
      }
      setPasscode('');
      onAuthenticated(data.token);
    } catch {
      setError('Unable to reach server.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="border border-slate-800 bg-[#0f1623] px-5 py-4 rounded-lg">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-100">
            <KeyRound className="w-4 h-4 text-blue-400 shrink-0" />
            <span>
              {isClaimMode
                ? 'Set Admin Passcode to Unlock Server Controls'
                : 'Unlock Admin Controls'}
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {isClaimMode
              ? 'First-run setup: create an admin passcode (min 4 characters) to protect live Discord server renames and snapshots.'
              : 'Enter your admin passcode to scan servers, save snapshots, and run mass nickname changes from this dashboard.'}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0"
        >
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder={isClaimMode ? 'Create passcode...' : 'Enter passcode...'}
            aria-label="Admin passcode"
            className="w-48 px-3 py-2 text-sm bg-[#090d16] border border-slate-700 rounded-md text-slate-100 placeholder-slate-500 focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {submitting
              ? 'Verifying...'
              : isClaimMode
              ? 'Save & Unlock'
              : 'Unlock'}
          </button>
        </form>
      </div>
      {error && (
        <p className="mt-2.5 text-xs text-red-400" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
