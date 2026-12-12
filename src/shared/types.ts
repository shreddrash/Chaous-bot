export interface MemberRecord {
  userId: string;
  username: string;
  globalName: string | null;
  nickname: string | null;
  displayName: string;
  isBot: boolean;
  isAiVirtual?: boolean;
  introLine?: string;
  manageable: boolean;
  highestRole: string;
  highestRolePosition: number;
  avatarUrl: string | null;
}

export interface GuildScanResult {
  guildId: string;
  guildName: string;
  scannedAt: string;
  scannedBy: string;
  totalMembers: number;
  humanMembers: number;
  botMembers: number;
  manageableCount: number;
  members: MemberRecord[];
}

export interface SnapshotMemberEntry {
  userId: string;
  username: string;
  globalName: string | null;
  previousNickname: string | null;
  displayName: string;
  isBot: boolean;
  isAiVirtual?: boolean;
}

export interface NameSnapshot {
  id: string;
  name: string;
  guildId: string;
  guildName: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  memberCount: number;
  members: SnapshotMemberEntry[];
}

export interface CommandActivityEntry {
  id: string;
  timestamp: string;
  source: 'discord' | 'dashboard';
  command: string;
  guildId: string;
  guildName: string;
  actor: string;
  summary: string;
  status: 'success' | 'warning' | 'error';
}

export interface GuildSummary {
  id: string;
  name: string;
  iconUrl: string | null;
  memberCount: number;
  botNickname: string | null;
  canManageNicknames: boolean;
  latestScanAt: string | null;
  snapshotCount: number;
}

export interface BotStatusResponse {
  configured: boolean;
  online: boolean;
  statusText: string;
  presenceActivity: string;
  botName: string;
  botTag: string | null;
  botId: string | null;
  clientId: string | null;
  avatarUrl: string | null;
  localLogoUrl: string;
  inviteUrl: string | null;
  uptimeSeconds: number;
  pingMs: number | null;
  guildCount: number;
  lastError: string | null;
  intentsReady: boolean;
  commandsRegistered: boolean;
}

export interface AuthStateResponse {
  configuredViaEnv: boolean;
  claimed: boolean;
  authenticated: boolean;
}

export interface OperationResult {
  ok: boolean;
  updated: number;
  unchanged: number;
  skippedUnmanageable: number;
  notInServer?: number;
  failed: number;
  summary: string;
}

export interface EmojiCatalogItem {
  name: string;
  category: string;
  label: string;
}

export interface EmojiInstallResult {
  ok: boolean;
  added: number;
  staticAdded?: number;
  animatedAdded?: number;
  skippedExisting: number;
  failed: number;
  totalAttempted?: number;
  totalAvailable?: number;
  availableSlotsBefore: number;
  maxSlots: number;
  addedNames: string[];
  rateLimitWait?: string | null;
  errorDetails?: string | null;
  summary: string;
}

export interface EmojiDeleteResult {
  ok: boolean;
  deleted: number;
  failed: number;
  totalBefore: number;
  summary: string;
}

export interface LiveEmojiItem {
  id: string;
  name: string;
  label: string;
  pack: string;
  animated: boolean;
  imageUrl: string;
  source: '7tv' | 'ffz';
  sizeBytes: number;
}

export interface GithubPackSummary {
  id: string;
  label: string;
  fileName: string;
  totalCount: number;
  staticCount: number;
  animatedCount: number;
}

export interface GithubPackEmojiItem {
  id: string;
  name: string;
  label: string;
  packId: string;
  packLabel: string;
  animated: boolean;
  ext: string;
  sizeBytes: number;
  previewUrl: string;
}


