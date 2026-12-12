import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  CommandActivityEntry,
  GuildScanResult,
  MemberRecord,
  NameSnapshot,
} from '../shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const SNAPSHOTS_FILE = path.join(DATA_DIR, 'snapshots.json');
const SCANS_FILE = path.join(DATA_DIR, 'scans.json');
const ACTIVITY_FILE = path.join(DATA_DIR, 'activity.json');
const AI_MEMBERS_FILE = path.join(DATA_DIR, 'ai_members.json');

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  ensureDataDir();
  if (!fs.existsSync(filePath)) {
    return fallback;
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) {
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFile<T>(filePath: string, data: T): void {
  ensureDataDir();
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path');
  }
  const tempPath = `${resolved}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempPath, resolved);
}

export function normalizeSnapshotId(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function listSnapshots(guildId?: string): NameSnapshot[] {
  const all = readJsonFile<NameSnapshot[]>(SNAPSHOTS_FILE, []);
  const filtered = guildId ? all.filter((s) => s.guildId === guildId) : all;
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function getSnapshot(guildId: string, name: string): NameSnapshot | null {
  const id = normalizeSnapshotId(name);
  const all = readJsonFile<NameSnapshot[]>(SNAPSHOTS_FILE, []);
  return all.find((s) => s.guildId === guildId && s.id === id) ?? null;
}

export function upsertSnapshot(snapshot: NameSnapshot): NameSnapshot {
  const all = readJsonFile<NameSnapshot[]>(SNAPSHOTS_FILE, []);
  const idx = all.findIndex(
    (s) => s.guildId === snapshot.guildId && s.id === snapshot.id
  );
  if (idx >= 0) {
    all[idx] = {
      ...snapshot,
      createdAt: all[idx].createdAt,
    };
  } else {
    all.push(snapshot);
  }
  writeJsonFile(SNAPSHOTS_FILE, all);
  return idx >= 0 ? all[idx] : snapshot;
}

export function deleteSnapshot(guildId: string, snapshotId: string): boolean {
  const id = normalizeSnapshotId(snapshotId);
  const all = readJsonFile<NameSnapshot[]>(SNAPSHOTS_FILE, []);
  const next = all.filter((s) => !(s.guildId === guildId && s.id === id));
  if (next.length === all.length) {
    return false;
  }
  writeJsonFile(SNAPSHOTS_FILE, next);
  return true;
}

export function getLatestScan(guildId: string): GuildScanResult | null {
  const scans = readJsonFile<Record<string, GuildScanResult>>(SCANS_FILE, {});
  return scans[guildId] ?? null;
}

export function saveLatestScan(scan: GuildScanResult): void {
  const scans = readJsonFile<Record<string, GuildScanResult>>(SCANS_FILE, {});
  scans[scan.guildId] = scan;
  writeJsonFile(SCANS_FILE, scans);
}

export function listAllScans(): GuildScanResult[] {
  const scans = readJsonFile<Record<string, GuildScanResult>>(SCANS_FILE, {});
  return Object.values(scans).sort((a, b) =>
    b.scannedAt.localeCompare(a.scannedAt)
  );
}

export function listActivity(limit = 50): CommandActivityEntry[] {
  const entries = readJsonFile<CommandActivityEntry[]>(ACTIVITY_FILE, []);
  return entries.slice(0, limit);
}

export function recordActivity(
  entry: Omit<CommandActivityEntry, 'id' | 'timestamp'>
): CommandActivityEntry {
  const entries = readJsonFile<CommandActivityEntry[]>(ACTIVITY_FILE, []);
  const created: CommandActivityEntry = {
    ...entry,
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
  };
  const updated = [created, ...entries].slice(0, 100);
  writeJsonFile(ACTIVITY_FILE, updated);
  return created;
}

export function listAiMembers(guildId: string): MemberRecord[] {
  const store = readJsonFile<Record<string, MemberRecord[]>>(
    AI_MEMBERS_FILE,
    {}
  );
  return store[guildId] ?? [];
}

export function addAiMembers(
  guildId: string,
  newMembers: MemberRecord[]
): MemberRecord[] {
  const store = readJsonFile<Record<string, MemberRecord[]>>(
    AI_MEMBERS_FILE,
    {}
  );
  const existing = store[guildId] ?? [];
  const combined = [...existing, ...newMembers].slice(0, 100);
  store[guildId] = combined;
  writeJsonFile(AI_MEMBERS_FILE, store);
  return combined;
}

export function updateAiMemberNickname(
  guildId: string,
  userId: string,
  nickname: string | null
): boolean {
  const store = readJsonFile<Record<string, MemberRecord[]>>(
    AI_MEMBERS_FILE,
    {}
  );
  const existing = store[guildId] ?? [];
  const idx = existing.findIndex((m) => m.userId === userId);
  if (idx < 0) return false;
  const member = existing[idx];
  existing[idx] = {
    ...member,
    nickname,
    displayName: nickname || member.globalName || member.username,
  };
  store[guildId] = existing;
  writeJsonFile(AI_MEMBERS_FILE, store);
  return true;
}

export function clearAiMembers(guildId: string): number {
  const store = readJsonFile<Record<string, MemberRecord[]>>(
    AI_MEMBERS_FILE,
    {}
  );
  const count = (store[guildId] ?? []).length;
  store[guildId] = [];
  writeJsonFile(AI_MEMBERS_FILE, store);
  return count;
}
