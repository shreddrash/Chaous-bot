import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import { Resvg } from '@resvg/resvg-js';
import {
  ChatInputCommandInteraction,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  Guild,
  GuildMember,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} from 'discord.js';
import type {
  BotStatusResponse,
  EmojiDeleteResult,
  EmojiInstallResult,
  GuildScanResult,
  GuildSummary,
  LiveEmojiItem,
  MemberRecord,
  NameSnapshot,
  OperationResult,
} from '../shared/types.ts';
import {
  addAiMembers,
  clearAiMembers,
  getLatestScan,
  getSnapshot,
  listAiMembers,
  listSnapshots,
  normalizeSnapshotId,
  recordActivity,
  saveLatestScan,
  updateAiMemberNickname,
  upsertSnapshot,
} from './storage.ts';
import { generateAiSquadMembers } from './aiMembers.ts';
import {
  getEmojiSpecsForCategory,
  listEmojiCatalog,
  renderEmojiPng,
  type EmojiCategory,
} from './emojiPack.ts';
import {
  downloadAllowedEmojiBuffer,
  fetchLiveEmojiPack,
  type LivePackCategory,
} from './liveEmojiPacks.ts';
import { getGithubEmojiAsset } from './githubEmojiPacks.ts';

export const BOT_DISPLAY_NAME = 'CHAOS FAMILY';
export const DEFAULT_CHANGE_NICKNAME = 'LEGEND FOR SAHP';
export const DEFAULT_CLIENT_ID = '1581200957453107354';
export const LOCAL_LOGO_PUBLIC_URL =
  '/assets/aistudio/3B46B13F-343C-4A58-B1C6-F137E6519EC1_19c4602d.png';
const LOCAL_LOGO_DISK_PATH = path.resolve(
  process.cwd(),
  'public/assets/aistudio/3B46B13F-343C-4A58-B1C6-F137E6519EC1_19c4602d.png'
);

const slashCommandDefinitions = [
  new SlashCommandBuilder()
    .setName('emozy')
    .setDescription('Add or remove all server emojis')
    .addSubcommandGroup((group) =>
      group
        .setName('add')
        .setDescription('Add crazy & animated GIF emojis to this server')
        .addSubcommand((sub) =>
          sub
            .setName('all')
            .setDescription(
              'Add crazy animated GIF + static PNG emojis (up to server limit)'
            )
            .addStringOption((opt) =>
              opt
                .setName('pack')
                .setDescription(
                  'Optional category (defaults to ALL Crazy + Animated GIF Mix)'
                )
                .setRequired(false)
                .addChoices(
                  { name: 'All Crazy + GIF Mix (all)', value: 'all' },
                  { name: 'Animated GIFs Only (live_gif)', value: 'live_gif' },
                  { name: 'Crazy & Savage (live_crazy)', value: 'live_crazy' },
                  { name: 'Pepe Memes (live_pepe)', value: 'live_pepe' },
                  { name: 'Cats & Chaotic Pets (live_cat)', value: 'live_cat' },
                  { name: 'Top Memes (live_meme)', value: 'live_meme' },
                  { name: 'Anime & Waifu (live_anime)', value: 'live_anime' },
                  { name: 'Gaming & GTA (live_gaming)', value: 'live_gaming' },
                  { name: 'CHAOS Logo & Built-in (chaos)', value: 'chaos' }
                )
            )
        )
    )
    .addSubcommandGroup((group) =>
      group
        .setName('remove')
        .setDescription('Remove emojis from this server')
        .addSubcommand((sub) =>
          sub
            .setName('all')
            .setDescription(
              'Remove ALL custom emojis from this server (including yours)'
            )
        )
    ),
];

function buildInviteUrl(clientId: string | null): string | null {
  if (!clientId) return null;
  // Permissions: Manage Nicknames (134217728) + Manage Webhooks (536870912) + Manage Expressions (1073741824) + View Channels (1024) + Send Messages (2048) + Embed Links (16384)
  const permissions = '1744849920';
  return `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(
    clientId
  )}&permissions=${permissions}&scope=bot%20applications.commands`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(label)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface EmojiProgressStats {
  added: number;
  staticAdded: number;
  animatedAdded: number;
  failed: number;
  skippedExisting: number;
  processed: number;
  target: number;
  lastName: string;
  lastStatus: 'added' | 'failed';
}

function formatRateLimitWait(err: unknown): string | null {
  if (!err || typeof err !== 'object') return null;
  const maybe = err as {
    name?: string;
    timeToReset?: number;
    retryAfter?: number;
    sublimitTimeout?: number;
  };
  if (
    maybe.name === 'RateLimitError' ||
    typeof maybe.timeToReset === 'number' ||
    typeof maybe.retryAfter === 'number' ||
    typeof maybe.sublimitTimeout === 'number'
  ) {
    const ms = Math.max(
      typeof maybe.timeToReset === 'number' ? maybe.timeToReset : 0,
      typeof maybe.retryAfter === 'number' ? maybe.retryAfter : 0,
      typeof maybe.sublimitTimeout === 'number' ? maybe.sublimitTimeout : 0
    );
    const secs = Math.max(1, Math.ceil(ms / 1000));
    const mins = Math.floor(secs / 60);
    return mins > 0 ? `${mins}m ${secs % 60}s` : `${secs}s`;
  }
  return null;
}

function extractDiscordError(err: unknown): string {
  const wait = formatRateLimitWait(err);
  if (wait) {
    return `Discord rate-limited emoji uploads on this server (wait ~${wait} before uploading more).`;
  }
  if (err instanceof Error) return err.message;
  return String(err);
}

function mapMemberRecord(member: GuildMember): MemberRecord {
  return {
    userId: member.id,
    username: member.user.username,
    globalName: member.user.globalName ?? null,
    nickname: member.nickname ?? null,
    displayName: member.displayName,
    isBot: member.user.bot,
    manageable: member.manageable,
    highestRole: member.roles.highest?.name ?? '@everyone',
    highestRolePosition: member.roles.highest?.position ?? 0,
    avatarUrl: member.user.displayAvatarURL({ size: 64 }),
  };
}

class ChaosDiscordBotService {
  private client: Client | null = null;
  private ready = false;
  private intentsReady = false;
  private commandsRegistered = false;
  private lastError: string | null = null;
  private startedAt: number | null = null;
  private presenceTimer: NodeJS.Timeout | null = null;
  private isConnecting = false;

  private getToken(): string | null {
    const token = process.env.DISCORD_TOKEN?.trim();
    return token && token.length > 0 ? token : null;
  }

  private getClientId(): string {
    if (this.client?.user?.id) {
      return this.client.user.id;
    }
    const envId = process.env.DISCORD_CLIENT_ID?.trim();
    return envId && envId.length > 0 ? envId : DEFAULT_CLIENT_ID;
  }

  public async start(allowBasicFallback = true): Promise<void> {
    const token = this.getToken();
    if (!token) {
      this.ready = false;
      this.lastError = null;
      return;
    }
    if (this.isConnecting || this.ready) {
      return;
    }
    this.isConnecting = true;
    this.lastError = null;

    await this.connectClient(token, true, allowBasicFallback);
  }

  private async connectClient(
    token: string,
    withMembersIntent: boolean,
    allowBasicFallback: boolean
  ): Promise<void> {
    if (this.client) {
      try {
        await this.client.destroy();
      } catch {
        // ignore cleanup error
      }
      this.client = null;
    }

    const intents = withMembersIntent
      ? [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers]
      : [GatewayIntentBits.Guilds];

    const client = new Client({
      intents,
      rest: {
        rejectOnRateLimit: (info) => {
          const waitMs = Math.max(
            info.timeToReset ?? 0,
            info.retryAfter ?? 0,
            info.sublimitTimeout ?? 0
          );
          return info.route.includes('/emojis') && waitMs > 5000;
        },
      },
    });
    this.client = client;

    client.once(Events.ClientReady, async (readyClient) => {
      this.ready = true;
      this.intentsReady = withMembersIntent;
      this.startedAt = Date.now();
      this.isConnecting = false;
      this.lastError = withMembersIntent
        ? null
        : 'Bot is Online, but "Server Members Intent" is OFF in the Discord Developer Portal. Enable it under Bot -> Privileged Gateway Intents and click Reconnect Bot so /scan and /save can access all members.';

      this.applyPresence();
      if (this.presenceTimer) {
        clearInterval(this.presenceTimer);
      }
      // Keep presence refreshed every 10 minutes for 24/7 uptime
      this.presenceTimer = setInterval(() => {
        this.applyPresence();
      }, 10 * 60 * 1000);

      console.log(
        `[CHAOS FAMILY] Connected as ${readyClient.user.tag} across ${readyClient.guilds.cache.size} server(s) (membersIntent=${withMembersIntent}).`
      );

      if (
        readyClient.user.username !== BOT_DISPLAY_NAME ||
        !readyClient.user.avatar
      ) {
        await this.syncBotProfile().catch(() => {});
      }

      await this.registerCommandsForAllGuilds();
    });

    client.on(Events.GuildCreate, async (guild) => {
      await this.registerGuildCommands(guild.id);
      recordActivity({
        source: 'discord',
        command: 'guild-join',
        guildId: guild.id,
        guildName: guild.name,
        actor: BOT_DISPLAY_NAME,
        summary: `Bot joined server "${guild.name}" and registered slash commands.`,
        status: 'success',
      });
    });

    client.on(Events.InteractionCreate, async (interaction) => {
      if (interaction.isAutocomplete()) {
        await this.handleAutocomplete(interaction).catch(() => {});
        return;
      }
      if (interaction.isChatInputCommand()) {
        await this.handleSlashCommand(interaction);
      }
    });

    client.on(Events.Error, (err) => {
      this.lastError = err.message;
      console.error('[CHAOS FAMILY] Discord client error:', err.message);
    });

    client.on(Events.ShardDisconnect, () => {
      this.ready = false;
    });

    client.on(Events.ShardResume, () => {
      this.ready = true;
      this.applyPresence();
    });

    try {
      await client.login(token);
    } catch (err) {
      this.ready = false;
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      if (lower.includes('disallowed intent') && withMembersIntent && allowBasicFallback) {
        this.intentsReady = false;
        console.warn(
          '[CHAOS FAMILY] Server Members Intent is disabled in Developer Portal; starting in basic online mode.'
        );
        await this.connectClient(token, false, false);
        return;
      }

      this.isConnecting = false;
      if (lower.includes('disallowed intent')) {
        this.intentsReady = false;
        this.lastError =
          'Enable "Server Members Intent" under Bot -> Privileged Gateway Intents in the Discord Developer Portal.';
      } else if (lower.includes('invalid token')) {
        this.lastError =
          'The configured DISCORD_TOKEN was rejected by Discord. Reset your token in the Discord Developer Portal and update DISCORD_TOKEN in Secrets.';
      } else {
        this.lastError = msg;
        setTimeout(() => {
          if (!this.ready && !this.isConnecting && this.getToken()) {
            this.start().catch(() => {});
          }
        }, 20000);
      }
      console.error('[CHAOS FAMILY] Login failed:', this.lastError);
    }
  }

  public async stop(): Promise<void> {
    this.ready = false;
    this.isConnecting = false;
    if (this.presenceTimer) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
    if (this.client) {
      try {
        await this.client.destroy();
      } catch {
        // ignore
      }
      this.client = null;
    }
  }

  public async reconnect(): Promise<void> {
    await this.stop();
    await this.start();
  }

  private applyPresence(): void {
    if (!this.client?.user) return;
    this.client.user.setPresence({
      status: 'online',
      activities: [],
    });
  }

  public async syncBotProfile(): Promise<{
    ok: boolean;
    message: string;
  }> {
    if (!this.client?.user || !this.ready) {
      return { ok: false, message: 'Bot must be online to sync profile.' };
    }
    const notes: string[] = [];
    try {
      if (this.client.user.username !== BOT_DISPLAY_NAME) {
        await this.client.user.setUsername(BOT_DISPLAY_NAME);
        notes.push(`Username updated to ${BOT_DISPLAY_NAME}`);
      } else {
        notes.push(`Username already "${BOT_DISPLAY_NAME}"`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notes.push(`Username note: ${msg}`);
    }

    try {
      if (fs.existsSync(LOCAL_LOGO_DISK_PATH)) {
        const avatarBuffer = fs.readFileSync(LOCAL_LOGO_DISK_PATH);
        await this.client.user.setAvatar(avatarBuffer);
        notes.push('Avatar synced to CHAOS FAMILY logo');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      notes.push(`Avatar note: ${msg}`);
    }

    this.applyPresence();
    notes.push('Status set to Online 24/7 (no custom bio or streaming text)');
    return { ok: true, message: notes.join(' · ') };
  }

  private async registerGuildCommands(guildId: string): Promise<void> {
    const token = this.getToken();
    const clientId = this.getClientId();
    if (!token || !clientId) return;

    const rest = new REST({ version: '10' }).setToken(token);
    const body = slashCommandDefinitions.map((cmd) => cmd.toJSON());
    try {
      await rest.put(Routes.applicationGuildCommands(clientId, guildId), {
        body,
      });
      this.commandsRegistered = true;
    } catch (err) {
      console.error(
        `[CHAOS FAMILY] Failed to register commands for guild ${guildId}:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  public async registerCommandsForAllGuilds(): Promise<number> {
    if (!this.client || !this.ready) return 0;
    const token = this.getToken();
    const clientId = this.getClientId();
    if (token && clientId) {
      try {
        const rest = new REST({ version: '10' }).setToken(token);
        await rest.put(Routes.applicationCommands(clientId), { body: [] });
      } catch {
        // ignore global command cleanup error
      }
    }
    const guilds = Array.from(this.client.guilds.cache.values());
    for (const guild of guilds) {
      await this.registerGuildCommands(guild.id);
    }
    return guilds.length;
  }

  public getStatus(): BotStatusResponse {
    const configured = this.getToken() !== null;
    const clientId = this.getClientId();
    const online = this.ready && Boolean(this.client?.user);
    const uptimeSeconds =
      online && this.startedAt
        ? Math.floor((Date.now() - this.startedAt) / 1000)
        : 0;

    let statusText = 'Waiting for DISCORD_TOKEN secret';
    if (configured && online) {
      statusText = 'Online 24/7';
    } else if (configured && this.lastError) {
      statusText = 'Connection Error';
    } else if (configured) {
      statusText = 'Connecting to Discord Gateway';
    }

    return {
      configured,
      online,
      statusText,
      presenceActivity: 'Online 24/7',
      botName: this.client?.user?.username ?? BOT_DISPLAY_NAME,
      botTag: this.client?.user?.tag ?? null,
      botId: this.client?.user?.id ?? null,
      clientId,
      avatarUrl: this.client?.user?.displayAvatarURL({ size: 256 }) ?? null,
      localLogoUrl: LOCAL_LOGO_PUBLIC_URL,
      inviteUrl: buildInviteUrl(clientId),
      uptimeSeconds,
      pingMs:
        online && this.client ? Math.max(0, Math.round(this.client.ws.ping)) : null,
      guildCount: online && this.client ? this.client.guilds.cache.size : 0,
      lastError: this.lastError,
      intentsReady: this.intentsReady,
      commandsRegistered: this.commandsRegistered,
    };
  }

  public listGuilds(): GuildSummary[] {
    if (!this.client || !this.ready) return [];
    const snapshots = listSnapshots();
    return Array.from(this.client.guilds.cache.values()).map((guild) => {
      const me = guild.members.me;
      const latestScan = getLatestScan(guild.id);
      const guildSnapshots = snapshots.filter((s) => s.guildId === guild.id);
      return {
        id: guild.id,
        name: guild.name,
        iconUrl: guild.iconURL({ size: 128 }),
        memberCount: guild.memberCount,
        botNickname: me?.nickname ?? null,
        canManageNicknames: Boolean(
          me?.permissions.has(PermissionFlagsBits.ManageNicknames) ||
            me?.permissions.has(PermissionFlagsBits.Administrator)
        ),
        latestScanAt: latestScan?.scannedAt ?? null,
        snapshotCount: guildSnapshots.length,
      };
    });
  }

  private getGuildOrThrow(guildId: string): Guild {
    if (!this.client || !this.ready) {
      throw new Error('Bot is currently offline.');
    }
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) {
      throw new Error('Discord server not found.');
    }
    return guild;
  }

  private assertMembersIntentReady(): void {
    if (!this.intentsReady) {
      throw new Error(
        'Server Members Intent is OFF in the Discord Developer Portal. Go to Bot -> Privileged Gateway Intents, toggle "Server Members Intent" ON, then click Reconnect Bot.'
      );
    }
  }

  public async spawnAiMembersForGuild(
    guildId: string,
    count = 5,
    actor = 'Dashboard Admin',
    source: 'discord' | 'dashboard' = 'dashboard'
  ): Promise<{ created: MemberRecord[]; totalAiMembers: number }> {
    const guild = this.getGuildOrThrow(guildId);
    const existingAi = listAiMembers(guildId);
    const existingNames = existingAi.map((m) => m.username);
    const created = await generateAiSquadMembers(
      guild.name,
      count,
      existingNames
    );
    const allAi = addAiMembers(guildId, created);

    recordActivity({
      source,
      command: `/start count:${created.length}`,
      guildId: guild.id,
      guildName: guild.name,
      actor,
      summary: `Generated ${created.length} harmless AI squad member(s) (${allAi.length} total AI members).`,
      status: 'success',
    });

    return { created, totalAiMembers: allAi.length };
  }

  public async addEmojisToGuild(
    guildId: string,
    scope: string = 'all',
    requestedLimit = 250,
    actor = 'Dashboard Admin',
    source: 'discord' | 'dashboard' = 'dashboard',
    onProgress?: (stats: EmojiProgressStats) => Promise<void>,
    searchQuery = ''
  ): Promise<EmojiInstallResult> {
    const cleanScope = scope.toLowerCase();
    const cleanSearch = searchQuery.trim();

    if (cleanSearch.length > 0 || cleanScope.startsWith('live_')) {
      const livePack = (
        cleanScope.startsWith('live_')
          ? cleanScope.slice(5)
          : 'all'
      ) as LivePackCategory;
      const items = await fetchLiveEmojiPack(livePack, cleanSearch);
      return this.addLiveEmojisToGuild(
        guildId,
        items,
        requestedLimit,
        actor,
        source,
        onProgress,
        cleanSearch ? `/emozy add search:${cleanSearch}` : `/emozy add ${cleanScope}`
      );
    }

    const guild = this.getGuildOrThrow(guildId);
    const me = guild.members.me;
    const canManageEmojis = Boolean(
      me?.permissions.has(PermissionFlagsBits.ManageGuildExpressions) ||
        me?.permissions.has(PermissionFlagsBits.Administrator)
    );
    if (!canManageEmojis) {
      throw new Error(
        'Bot needs the "Manage Expressions" (Manage Emojis) permission. Re-invite the bot using the Invite Bot link or enable Manage Expressions on its role.'
      );
    }

    const existing = await guild.emojis.fetch();
    const existingStaticCount = existing.filter((e) => !e.animated).size;
    const existingAnimCount = existing.filter((e) => e.animated).size;
    const tierLimits: Record<number, number> = {
      0: 50,
      1: 100,
      2: 150,
      3: 250,
    };
    const maxSlots = tierLimits[guild.premiumTier] ?? 50;
    let freeStatic = Math.max(0, maxSlots - existingStaticCount);
    let freeAnim = Math.max(0, maxSlots - existingAnimCount);
    const availableSlotsBefore = freeStatic + freeAnim;

    if (cleanScope === 'all') {
      if (freeStatic <= 0 && freeAnim <= 0) {
        throw new Error(
          `This server already reached both static (${existingStaticCount}/${maxSlots}) and animated (${existingAnimCount}/${maxSlots}) emoji limits. Run /emozy remove all first to free slots.`
        );
      }
    } else if (freeStatic <= 0 && freeAnim <= 0) {
      throw new Error(
        `This server already reached its emoji limit (${existingStaticCount}/${maxSlots} static, ${existingAnimCount}/${maxSlots} animated). Run /emozy remove all first.`
      );
    }

    const existingNames = new Set(
      existing.map((e) => (e.name ?? '').toLowerCase())
    );

    type QueueEntry =
      | { kind: 'spec'; name: string; animated: false }
      | { kind: 'live'; name: string; animated: boolean; imageUrl: string };

    const queueCandidates: QueueEntry[] = [];

    if (cleanScope === 'all') {
      // Interleave live animated GIFs + live static PNGs + CHAOS logo & crazy PNGs (no GitHub packs)
      const liveAll = await fetchLiveEmojiPack('all').catch(() => []);
      const chaosTop = getEmojiSpecsForCategory('chaos')
        .filter((s) => !s.name.includes('sahp'))
        .slice(0, 6);
      const builtinAll = getEmojiSpecsForCategory('all');

      for (const s of chaosTop) {
        queueCandidates.push({ kind: 'spec', name: s.name, animated: false });
      }
      for (const item of liveAll) {
        queueCandidates.push({
          kind: 'live',
          name: item.name,
          animated: item.animated,
          imageUrl: item.imageUrl,
        });
      }
      for (const s of builtinAll) {
        queueCandidates.push({ kind: 'spec', name: s.name, animated: false });
      }
    } else {
      const cat = cleanScope as EmojiCategory;
      for (const s of getEmojiSpecsForCategory(cat)) {
        queueCandidates.push({ kind: 'spec', name: s.name, animated: false });
      }
    }

    const seenInRun = new Set<string>();
    const pending: QueueEntry[] = [];
    let skippedExisting = 0;

    for (const entry of queueCandidates) {
      const lower = entry.name.toLowerCase();
      if (seenInRun.has(lower)) continue;
      seenInRun.add(lower);
      if (existingNames.has(lower)) {
        skippedExisting++;
        continue;
      }
      pending.push(entry);
    }

    // Only keep entries that actually have open static/animated slots in this server
    const cap = Math.max(1, requestedLimit);
    const plannedQueue: QueueEntry[] = [];
    let simStatic = freeStatic;
    let simAnim = freeAnim;
    for (const entry of pending) {
      if (plannedQueue.length >= cap) break;
      if (entry.animated) {
        if (simAnim <= 0) continue;
        simAnim--;
      } else {
        if (simStatic <= 0) continue;
        simStatic--;
      }
      plannedQueue.push(entry);
    }

    const addedNames: string[] = [];
    let staticAdded = 0;
    let animatedAdded = 0;
    let failed = 0;
    let processed = 0;
    let rateLimitWait: string | null = null;
    let rateLimitNote: string | null = null;
    let firstErrorNote: string | null = null;
    const totalTarget = plannedQueue.length;

    for (const entry of plannedQueue) {
      if (addedNames.length >= cap) break;
      if (entry.animated && freeAnim <= 0) continue;
      if (!entry.animated && freeStatic <= 0) continue;
      if (freeStatic <= 0 && freeAnim <= 0) break;

      processed++;
      try {
        const buffer =
          entry.kind === 'spec'
            ? renderEmojiPng(entry.name).buffer
            : await downloadAllowedEmojiBuffer(entry.imageUrl);

        const mime = entry.animated ? 'image/gif' : 'image/png';
        const dataUri = `data:${mime};base64,${buffer.toString('base64')}`;

        await withTimeout(
          guild.emojis.create({
            attachment: dataUri,
            name: entry.name,
            reason: `CHAOS FAMILY /emozy add all (${cleanScope}) by ${actor}`,
          }),
          15000,
          'Discord emoji upload timed out after 15s (server may be rate-limited).'
        );

        addedNames.push(entry.name);
        if (entry.animated) {
          freeAnim--;
          animatedAdded++;
        } else {
          freeStatic--;
          staticAdded++;
        }

        if (
          onProgress &&
          (processed === 1 || processed % 3 === 0 || processed === totalTarget)
        ) {
          await onProgress({
            added: addedNames.length,
            staticAdded,
            animatedAdded,
            failed,
            skippedExisting,
            processed,
            target: totalTarget,
            lastName: entry.name,
            lastStatus: 'added',
          }).catch(() => {});
        }
        await sleep(550);
      } catch (err) {
        const wait = formatRateLimitWait(err);
        if (wait) {
          rateLimitWait = wait;
          failed++;
          rateLimitNote = `Discord rate-limited emoji uploads on this server — wait ~${wait} before adding more (Discord allows ~50 emoji uploads per hour per server).`;
          break;
        }
        const msg = extractDiscordError(err);
        if (
          msg.includes('Maximum number of emojis reached') ||
          msg.includes('30008')
        ) {
          if (entry.animated) {
            freeAnim = 0;
          } else {
            freeStatic = 0;
          }
          if (freeStatic <= 0 && freeAnim <= 0) break;
          continue;
        }
        if (msg.includes('Missing Permissions') || msg.includes('50013')) {
          firstErrorNote =
            'Bot lacks the Manage Expressions permission on this server.';
          failed++;
          break;
        }
        if (!firstErrorNote) firstErrorNote = msg;
        failed++;
        if (
          onProgress &&
          (processed === 1 || processed % 3 === 0 || processed === totalTarget)
        ) {
          await onProgress({
            added: addedNames.length,
            staticAdded,
            animatedAdded,
            failed,
            skippedExisting,
            processed,
            target: totalTarget,
            lastName: entry.name,
            lastStatus: 'failed',
          }).catch(() => {});
        }
      }
    }

    const extraNote = rateLimitNote
      ? ` ${rateLimitNote}`
      : firstErrorNote
      ? ` Error: ${firstErrorNote}`
      : '';
    const summary = `Added ${addedNames.length} emoji(s) (${staticAdded} PNG, ${animatedAdded} GIF) to "${guild.name}" — ${failed} failed, ${skippedExisting} already existed, ${availableSlotsBefore} free slots before run (server max ${maxSlots}/type).${extraNote}`;

    recordActivity({
      source,
      command: `/emozy add ${cleanScope}`,
      guildId: guild.id,
      guildName: guild.name,
      actor,
      summary,
      status:
        addedNames.length === 0 && (Boolean(rateLimitNote) || failed > 0)
          ? 'error'
          : rateLimitNote || failed > 0
          ? 'warning'
          : 'success',
    });

    return {
      ok: true,
      added: addedNames.length,
      staticAdded,
      animatedAdded,
      skippedExisting,
      failed,
      totalAttempted: processed,
      totalAvailable: totalTarget,
      availableSlotsBefore,
      maxSlots,
      addedNames,
      rateLimitWait,
      errorDetails: rateLimitNote ?? firstErrorNote,
      summary,
    };
  }

  public async addLiveEmojisToGuild(
    guildId: string,
    items: LiveEmojiItem[],
    requestedLimit = 250,
    actor = 'Dashboard Admin',
    source: 'discord' | 'dashboard' = 'dashboard',
    onProgress?: (stats: EmojiProgressStats) => Promise<void>,
    commandLabel = 'Live Emoji Pack'
  ): Promise<EmojiInstallResult> {
    const guild = this.getGuildOrThrow(guildId);
    const me = guild.members.me;
    const canManageEmojis = Boolean(
      me?.permissions.has(PermissionFlagsBits.ManageGuildExpressions) ||
        me?.permissions.has(PermissionFlagsBits.Administrator)
    );
    if (!canManageEmojis) {
      throw new Error(
        'Bot needs the "Manage Expressions" (Manage Emojis) permission.'
      );
    }

    if (items.length === 0) {
      throw new Error('No matching community emojis were found for that pack or search.');
    }

    const existing = await guild.emojis.fetch();
    const existingStaticCount = existing.filter((e) => !e.animated).size;
    const existingAnimCount = existing.filter((e) => e.animated).size;
    const tierLimits: Record<number, number> = {
      0: 50,
      1: 100,
      2: 150,
      3: 250,
    };
    const maxSlots = tierLimits[guild.premiumTier] ?? 50;
    let freeStatic = Math.max(0, maxSlots - existingStaticCount);
    let freeAnim = Math.max(0, maxSlots - existingAnimCount);
    const availableSlotsBefore = freeStatic + freeAnim;

    if (freeStatic <= 0 && freeAnim <= 0) {
      throw new Error(
        `This server already reached both static (${existingStaticCount}/${maxSlots}) and animated (${existingAnimCount}/${maxSlots}) limits. Run /emozy remove all first to free slots.`
      );
    }

    const existingNames = new Set(
      existing.map((e) => (e.name ?? '').toLowerCase())
    );
    const seen = new Set<string>();
    const pending: LiveEmojiItem[] = [];
    let skippedExisting = 0;

    for (const item of items) {
      const lower = item.name.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);
      if (existingNames.has(lower)) {
        skippedExisting++;
        continue;
      }
      pending.push(item);
    }

    const cap = Math.max(1, requestedLimit);
    const plannedQueue: LiveEmojiItem[] = [];
    let simStatic = freeStatic;
    let simAnim = freeAnim;
    for (const item of pending) {
      if (plannedQueue.length >= cap) break;
      if (item.animated) {
        if (simAnim <= 0) continue;
        simAnim--;
      } else {
        if (simStatic <= 0) continue;
        simStatic--;
      }
      plannedQueue.push(item);
    }

    const addedNames: string[] = [];
    let staticAdded = 0;
    let animatedAdded = 0;
    let failed = 0;
    let processed = 0;
    let rateLimitWait: string | null = null;
    let rateLimitNote: string | null = null;
    let firstErrorNote: string | null = null;
    const totalTarget = plannedQueue.length;

    for (const item of plannedQueue) {
      if (addedNames.length >= cap) break;
      if (item.animated && freeAnim <= 0) continue;
      if (!item.animated && freeStatic <= 0) continue;
      if (freeStatic <= 0 && freeAnim <= 0) break;

      processed++;
      try {
        const buffer = await downloadAllowedEmojiBuffer(item.imageUrl);
        const mime = item.animated ? 'image/gif' : 'image/png';
        const dataUri = `data:${mime};base64,${buffer.toString('base64')}`;
        await withTimeout(
          guild.emojis.create({
            attachment: dataUri,
            name: item.name,
            reason: `CHAOS FAMILY ${commandLabel} by ${actor}`,
          }),
          15000,
          'Discord emoji upload timed out after 15s (server may be rate-limited).'
        );
        addedNames.push(item.name);
        if (item.animated) {
          freeAnim--;
          animatedAdded++;
        } else {
          freeStatic--;
          staticAdded++;
        }
        if (
          onProgress &&
          (processed === 1 || processed % 3 === 0 || processed === totalTarget)
        ) {
          await onProgress({
            added: addedNames.length,
            staticAdded,
            animatedAdded,
            failed,
            skippedExisting,
            processed,
            target: totalTarget,
            lastName: item.name,
            lastStatus: 'added',
          }).catch(() => {});
        }
        await sleep(550);
      } catch (err) {
        const wait = formatRateLimitWait(err);
        if (wait) {
          rateLimitWait = wait;
          failed++;
          rateLimitNote = `Discord rate-limited emoji uploads on this server — wait ~${wait} before adding more.`;
          break;
        }
        const msg = extractDiscordError(err);
        if (
          msg.includes('Maximum number of emojis reached') ||
          msg.includes('30008')
        ) {
          if (item.animated) {
            freeAnim = 0;
          } else {
            freeStatic = 0;
          }
          if (freeStatic <= 0 && freeAnim <= 0) break;
          continue;
        }
        if (msg.includes('Missing Permissions') || msg.includes('50013')) {
          firstErrorNote =
            'Bot lacks the Manage Expressions permission on this server.';
          failed++;
          break;
        }
        if (!firstErrorNote) firstErrorNote = msg;
        failed++;
      }
    }

    const extraNote = rateLimitNote
      ? ` ${rateLimitNote}`
      : firstErrorNote
      ? ` Error: ${firstErrorNote}`
      : '';
    const summary = `Added ${addedNames.length} community emoji(s) (${staticAdded} PNG, ${animatedAdded} GIF) to "${guild.name}" — ${failed} failed, ${skippedExisting} already existed, ${availableSlotsBefore} free slots before run (server max ${maxSlots}/type).${extraNote}`;

    recordActivity({
      source,
      command: commandLabel,
      guildId: guild.id,
      guildName: guild.name,
      actor,
      summary,
      status:
        addedNames.length === 0 && (Boolean(rateLimitNote) || failed > 0)
          ? 'error'
          : rateLimitNote || failed > 0
          ? 'warning'
          : 'success',
    });

    return {
      ok: true,
      added: addedNames.length,
      staticAdded,
      animatedAdded,
      skippedExisting,
      failed,
      totalAttempted: processed,
      totalAvailable: totalTarget,
      availableSlotsBefore,
      maxSlots,
      addedNames,
      rateLimitWait,
      errorDetails: rateLimitNote ?? firstErrorNote,
      summary,
    };
  }

  public async addSingleGithubEmojiToGuild(
    guildId: string,
    assetId: string,
    actor = 'Dashboard Admin',
    source: 'discord' | 'dashboard' = 'dashboard'
  ): Promise<EmojiInstallResult> {
    const guild = this.getGuildOrThrow(guildId);
    const me = guild.members.me;
    const canManageEmojis = Boolean(
      me?.permissions.has(PermissionFlagsBits.ManageGuildExpressions) ||
        me?.permissions.has(PermissionFlagsBits.Administrator)
    );
    if (!canManageEmojis) {
      throw new Error(
        'Bot needs the "Manage Expressions" (Manage Emojis) permission.'
      );
    }

    const asset = await getGithubEmojiAsset(assetId);
    if (!asset) {
      throw new Error('Emoji asset not found in pack.');
    }

    const existing = await guild.emojis.fetch();
    const tierLimits: Record<number, number> = { 0: 50, 1: 100, 2: 150, 3: 250 };
    const maxSlots = tierLimits[guild.premiumTier] ?? 50;
    const existingStaticCount = existing.filter((e) => !e.animated).size;
    const existingAnimCount = existing.filter((e) => e.animated).size;
    const freeStatic = Math.max(0, maxSlots - existingStaticCount);
    const freeAnim = Math.max(0, maxSlots - existingAnimCount);
    const availableSlotsBefore = freeStatic + freeAnim;

    if (existing.some((e) => (e.name ?? '').toLowerCase() === asset.name.toLowerCase())) {
      return {
        ok: true,
        added: 0,
        staticAdded: 0,
        animatedAdded: 0,
        skippedExisting: 1,
        failed: 0,
        availableSlotsBefore,
        maxSlots,
        addedNames: [],
        summary: `Emoji :${asset.name}: already exists in "${guild.name}".`,
      };
    }

    try {
      const dataUri = `data:${asset.contentType};base64,${asset.buffer.toString('base64')}`;
      await withTimeout(
        guild.emojis.create({
          attachment: dataUri,
          name: asset.name,
          reason: `CHAOS FAMILY single emoji add by ${actor}`,
        }),
        15000,
        'Discord emoji upload timed out after 15s (server may be rate-limited).'
      );
    } catch (err) {
      throw new Error(extractDiscordError(err));
    }

    const summary = `Added :${asset.name}: to "${guild.name}".`;
    recordActivity({
      source,
      command: `/emozy add (${asset.name})`,
      guildId: guild.id,
      guildName: guild.name,
      actor,
      summary,
      status: 'success',
    });

    return {
      ok: true,
      added: 1,
      staticAdded: asset.animated ? 0 : 1,
      animatedAdded: asset.animated ? 1 : 0,
      skippedExisting: 0,
      failed: 0,
      availableSlotsBefore,
      maxSlots,
      addedNames: [asset.name],
      summary,
    };
  }

  public async deleteAllEmojisFromGuild(
    guildId: string,
    scope: 'all' | 'pack' = 'all',
    actor = 'Dashboard Admin',
    source: 'discord' | 'dashboard' = 'dashboard',
    onProgress?: (deleted: number, failed: number, total: number) => Promise<void>
  ): Promise<EmojiDeleteResult> {
    const guild = this.getGuildOrThrow(guildId);
    const me = guild.members.me;
    const canManageEmojis = Boolean(
      me?.permissions.has(PermissionFlagsBits.ManageGuildExpressions) ||
        me?.permissions.has(PermissionFlagsBits.Administrator)
    );
    if (!canManageEmojis) {
      throw new Error(
        'Bot needs the "Manage Expressions" (Manage Emojis) permission to delete server emojis.'
      );
    }

    const existing = await guild.emojis.fetch();
    const packNames = new Set(
      listEmojiCatalog('all').map((e) => e.name.toLowerCase())
    );
    const targets = Array.from(existing.values()).filter((emoji) => {
      if (scope === 'pack') {
        return packNames.has((emoji.name ?? '').toLowerCase());
      }
      return true;
    });

    const totalBefore = existing.size;
    if (targets.length === 0) {
      const summary =
        scope === 'pack'
          ? `No CHAOS FAMILY pack emojis found to delete in "${guild.name}" (${totalBefore} total emojis in server).`
          : `No custom emojis found in "${guild.name}".`;
      return { ok: true, deleted: 0, failed: 0, totalBefore, summary };
    }

    let deleted = 0;
    let failed = 0;
    let processed = 0;
    let rateLimitNote: string | null = null;

    for (const emoji of targets) {
      processed++;
      try {
        await withTimeout(
          emoji.delete(`CHAOS FAMILY /emozy remove all (${scope}) by ${actor}`),
          15000,
          'Discord emoji delete timed out after 15s (rate-limited).'
        );
        deleted++;
        if (onProgress && (processed === 1 || processed % 3 === 0 || processed === targets.length)) {
          await onProgress(deleted, failed, targets.length).catch(() => {});
        }
        await sleep(300);
      } catch (err) {
        const wait = formatRateLimitWait(err);
        if (wait) {
          failed++;
          rateLimitNote = ` Discord rate-limited emoji deletions — wait ~${wait} before deleting the remaining emojis.`;
          break;
        }
        failed++;
      }
    }

    const summary = `Removed ${deleted} of ${targets.length} custom emoji(s) from "${guild.name}" (${failed} failed, ${Math.max(0, totalBefore - deleted)} remaining).${rateLimitNote ?? ''}`;
    recordActivity({
      source,
      command: `/emozy remove all`,
      guildId: guild.id,
      guildName: guild.name,
      actor,
      summary,
      status: rateLimitNote || failed > 0 ? 'warning' : 'success',
    });

    return {
      ok: true,
      deleted,
      failed,
      totalBefore,
      summary,
    };
  }

  public async importEmojiZipToGuild(
    guildId: string,
    zipBuffer: Buffer,
    actor = 'Dashboard Admin',
    source: 'discord' | 'dashboard' = 'dashboard'
  ): Promise<EmojiInstallResult> {
    if (zipBuffer.length > 15 * 1024 * 1024) {
      throw new Error('ZIP file exceeds 15 MB limit.');
    }

    const guild = this.getGuildOrThrow(guildId);
    const me = guild.members.me;
    const canManageEmojis = Boolean(
      me?.permissions.has(PermissionFlagsBits.ManageGuildExpressions) ||
        me?.permissions.has(PermissionFlagsBits.Administrator)
    );
    if (!canManageEmojis) {
      throw new Error(
        'Bot needs the "Manage Expressions" (Manage Emojis) permission to upload emoji packs.'
      );
    }

    const zip = await JSZip.loadAsync(zipBuffer);
    const existing = await guild.emojis.fetch();
    const existingStaticCount = existing.filter((e) => !e.animated).size;
    const existingAnimCount = existing.filter((e) => e.animated).size;

    const tierLimits: Record<number, number> = {
      0: 50,
      1: 100,
      2: 150,
      3: 250,
    };
    const maxSlots = tierLimits[guild.premiumTier] ?? 50;
    let freeStatic = Math.max(0, maxSlots - existingStaticCount);
    let freeAnim = Math.max(0, maxSlots - existingAnimCount);
    const availableSlotsBefore = freeStatic + freeAnim;

    if (freeStatic <= 0 && freeAnim <= 0) {
      throw new Error(
        `This server already reached both static and animated emoji limits (${maxSlots}/${maxSlots}). Delete emojis first to free slots.`
      );
    }

    const existingNames = new Set(
      existing.map((e) => (e.name ?? '').toLowerCase())
    );

    const allowedExts = new Set(['.png', '.gif', '.jpg', '.jpeg', '.webp']);
    const entries: Array<{ name: string; ext: string; entry: JSZip.JSZipObject }> = [];

    for (const [entryPath, zipEntry] of Object.entries(zip.files)) {
      if (zipEntry.dir) continue;
      if (
        entryPath.includes('..') ||
        entryPath.startsWith('/') ||
        entryPath.includes('\\') ||
        entryPath.includes('__MACOSX')
      ) {
        continue;
      }
      const base = path.posix.basename(entryPath);
      if (base.startsWith('.')) continue;
      const ext = path.posix.extname(base).toLowerCase();
      if (!allowedExts.has(ext)) continue;

      const rawStem = path.posix.basename(base, ext);
      let safeName = rawStem
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 32);
      if (safeName.length < 2) {
        safeName = `emoji_${safeName || 'pack'}`.slice(0, 32);
      }

      entries.push({ name: safeName, ext, entry: zipEntry });
      if (entries.length >= 250) break;
    }

    if (entries.length === 0) {
      throw new Error(
        'No valid .png, .gif, .jpg, or .webp emoji files found inside that ZIP archive.'
      );
    }

    let skippedExisting = 0;
    let failed = 0;
    let rateLimitNote: string | null = null;
    const addedNames: string[] = [];

    for (const item of entries) {
      const isAnimated = item.ext === '.gif';
      if (isAnimated && freeAnim <= 0) continue;
      if (!isAnimated && freeStatic <= 0) continue;

      if (existingNames.has(item.name)) {
        skippedExisting++;
        continue;
      }

      try {
        let buf = await item.entry.async('nodebuffer');
        if (buf.length > 256 * 1024) {
          if (isAnimated) {
            failed++;
            continue;
          }
          const mime =
            item.ext === '.jpg' || item.ext === '.jpeg'
              ? 'image/jpeg'
              : item.ext === '.webp'
              ? 'image/webp'
              : 'image/png';
          const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><image href="data:${mime};base64,${buf.toString('base64')}" x="0" y="0" width="128" height="128" preserveAspectRatio="xMidYMid meet"/></svg>`;
          const resvg = new Resvg(svg, { fitTo: { mode: 'width', value: 128 } });
          buf = Buffer.from(resvg.render().asPng());
          if (buf.length > 256 * 1024) {
            failed++;
            continue;
          }
        }

        await guild.emojis.create({
          attachment: buf,
          name: item.name,
          reason: `CHAOS FAMILY ZIP Pack Import by ${actor}`,
        });

        existingNames.add(item.name);
        addedNames.push(item.name);
        if (isAnimated) {
          freeAnim--;
        } else {
          freeStatic--;
        }
        await sleep(450);
      } catch (err) {
        const wait = formatRateLimitWait(err);
        if (wait) {
          rateLimitNote = ` Discord rate-limited emoji uploads on this server — wait ~${wait} before adding more.`;
          break;
        }
        const msg = extractDiscordError(err);
        if (
          msg.includes('Maximum number of emojis reached') ||
          msg.includes('30008')
        ) {
          if (isAnimated) {
            freeAnim = 0;
          } else {
            freeStatic = 0;
          }
          if (freeStatic <= 0 && freeAnim <= 0) break;
        } else {
          failed++;
        }
      }
    }

    const summary = `Imported ${addedNames.length} emoji(s) from ZIP pack into "${guild.name}" (${skippedExisting} already existed, server max ${maxSlots} per type, ${failed} failed).${rateLimitNote ?? ''}`;
    recordActivity({
      source,
      command: 'ZIP Emoji Pack Import',
      guildId: guild.id,
      guildName: guild.name,
      actor,
      summary,
      status: rateLimitNote || failed > 0 ? 'warning' : 'success',
    });

    return {
      ok: true,
      added: addedNames.length,
      skippedExisting,
      failed,
      availableSlotsBefore,
      maxSlots,
      addedNames,
      summary,
    };
  }

  public clearAiMembersForGuild(
    guildId: string,
    actor = 'Dashboard Admin',
    source: 'discord' | 'dashboard' = 'dashboard'
  ): number {
    const guild = this.getGuildOrThrow(guildId);
    const removed = clearAiMembers(guildId);
    recordActivity({
      source,
      command: '/start action:clear',
      guildId: guild.id,
      guildName: guild.name,
      actor,
      summary: `Removed ${removed} AI squad member(s) from ${guild.name}.`,
      status: 'success',
    });
    return removed;
  }

  public async scanGuild(
    guildId: string,
    actor = 'Dashboard Admin',
    source: 'discord' | 'dashboard' = 'dashboard'
  ): Promise<GuildScanResult> {
    const guild = this.getGuildOrThrow(guildId);
    const aiMembers = listAiMembers(guildId);

    let realMembers: MemberRecord[] = [];
    if (this.intentsReady) {
      const fetched = await guild.members.fetch();
      realMembers = Array.from(fetched.values()).map(mapMemberRecord);
    } else if (aiMembers.length === 0) {
      this.assertMembersIntentReady();
    }

    const members: MemberRecord[] = [...realMembers, ...aiMembers].sort(
      (a, b) => a.displayName.localeCompare(b.displayName)
    );

    const humanMembers = members.filter((m) => !m.isBot).length;
    const botMembers = members.length - humanMembers;
    const manageableCount = members.filter((m) => m.manageable).length;

    const scanResult: GuildScanResult = {
      guildId: guild.id,
      guildName: guild.name,
      scannedAt: new Date().toISOString(),
      scannedBy: actor,
      totalMembers: members.length,
      humanMembers,
      botMembers,
      manageableCount,
      members,
    };

    saveLatestScan(scanResult);
    recordActivity({
      source,
      command: '/scan',
      guildId: guild.id,
      guildName: guild.name,
      actor,
      summary: `Scanned ${members.length} members (${realMembers.length} server + ${aiMembers.length} AI squad, ${manageableCount} manageable).`,
      status: 'success',
    });

    return scanResult;
  }

  public async saveSnapshotForGuild(
    guildId: string,
    rawName: string,
    actor = 'Dashboard Admin',
    source: 'discord' | 'dashboard' = 'dashboard'
  ): Promise<NameSnapshot> {
    const trimmed = rawName.trim();
    if (!trimmed) {
      throw new Error('Snapshot name is required.');
    }
    const scan = await this.scanGuild(guildId, actor, source);
    const now = new Date().toISOString();
    const snapshot: NameSnapshot = {
      id: normalizeSnapshotId(trimmed),
      name: trimmed,
      guildId: scan.guildId,
      guildName: scan.guildName,
      createdAt: now,
      updatedAt: now,
      createdBy: actor,
      memberCount: scan.members.length,
      members: scan.members.map((m) => ({
        userId: m.userId,
        username: m.username,
        globalName: m.globalName,
        previousNickname: m.nickname,
        displayName: m.displayName,
        isBot: m.isBot,
        isAiVirtual: Boolean(m.isAiVirtual),
      })),
    };

    const saved = upsertSnapshot(snapshot);
    recordActivity({
      source,
      command: `/save ${trimmed}`,
      guildId: scan.guildId,
      guildName: scan.guildName,
      actor,
      summary: `Saved ${saved.memberCount} member names under snapshot "${saved.name}".`,
      status: 'success',
    });
    return saved;
  }

  public async changeGuildNicknames(
    guildId: string,
    targetNickname = DEFAULT_CHANGE_NICKNAME,
    targetScope = 'all',
    actor = 'Dashboard Admin',
    source: 'discord' | 'dashboard' = 'dashboard'
  ): Promise<OperationResult> {
    const guild = this.getGuildOrThrow(guildId);
    const nickname = targetNickname.trim() || DEFAULT_CHANGE_NICKNAME;
    const aiMembers = listAiMembers(guildId);

    if (!this.intentsReady && aiMembers.length === 0) {
      this.assertMembersIntentReady();
    }

    const scopeClean = targetScope.trim().replace(/[<@!>]/g, '');
    const isAll = scopeClean === '' || scopeClean.toLowerCase() === 'all';

    let updated = 0;
    let unchanged = 0;
    let skippedUnmanageable = 0;
    let failed = 0;

    if (this.intentsReady) {
      const fetched = await guild.members.fetch();
      const targets = isAll
        ? Array.from(fetched.values()).filter((m) => !m.user.bot)
        : Array.from(fetched.values()).filter((m) => m.id === scopeClean);

      for (const member of targets) {
        if (member.nickname === nickname) {
          unchanged++;
          continue;
        }
        if (!member.manageable) {
          skippedUnmanageable++;
          continue;
        }
        try {
          await member.setNickname(nickname, `CHAOS FAMILY /change by ${actor}`);
          updated++;
          if (updated % 5 === 0) {
            await sleep(250);
          }
        } catch {
          failed++;
        }
      }
    }

    const aiTargets = isAll
      ? aiMembers
      : aiMembers.filter((m) => m.userId === scopeClean);

    for (const aiMember of aiTargets) {
      if (aiMember.nickname === nickname) {
        unchanged++;
        continue;
      }
      if (updateAiMemberNickname(guildId, aiMember.userId, nickname)) {
        updated++;
      }
    }

    if (!isAll && updated === 0 && unchanged === 0 && skippedUnmanageable === 0) {
      return {
        ok: false,
        updated: 0,
        unchanged: 0,
        skippedUnmanageable: 0,
        failed: 0,
        summary: `No member matched target "${targetScope}".`,
      };
    }

    const summary = `Renamed ${updated} member(s) to "${nickname}" (${unchanged} already set, ${skippedUnmanageable} protected/higher role, ${failed} failed).`;
    recordActivity({
      source,
      command: `/change ${nickname} ${isAll ? 'all' : scopeClean}`,
      guildId: guild.id,
      guildName: guild.name,
      actor,
      summary,
      status: failed > 0 ? 'warning' : 'success',
    });

    return {
      ok: true,
      updated,
      unchanged,
      skippedUnmanageable,
      failed,
      summary,
    };
  }

  public async restoreOldNamesForGuild(
    guildId: string,
    snapshotName: string,
    targetScope = 'all',
    actor = 'Dashboard Admin',
    source: 'discord' | 'dashboard' = 'dashboard'
  ): Promise<OperationResult> {
    const guild = this.getGuildOrThrow(guildId);
    const snapshot = getSnapshot(guildId, snapshotName);
    if (!snapshot) {
      const available = listSnapshots(guildId)
        .map((s) => `"${s.name}"`)
        .join(', ');
      throw new Error(
        available
          ? `Snapshot "${snapshotName}" not found. Available snapshots: ${available}`
          : `Snapshot "${snapshotName}" not found. Run /save first.`
      );
    }

    const hasAiInSnapshot = snapshot.members.some((m) => m.isAiVirtual);
    if (!this.intentsReady && !hasAiInSnapshot) {
      this.assertMembersIntentReady();
    }

    const fetched = this.intentsReady ? await guild.members.fetch() : null;
    const scopeClean = targetScope.trim().replace(/[<@!>]/g, '');
    const isAll = scopeClean === '' || scopeClean.toLowerCase() === 'all';

    const entries = isAll
      ? snapshot.members.filter((m) => !m.isBot)
      : snapshot.members.filter((m) => m.userId === scopeClean);

    let updated = 0;
    let unchanged = 0;
    let skippedUnmanageable = 0;
    let notInServer = 0;
    let failed = 0;

    const currentAiMap = new Map(
      listAiMembers(guildId).map((m) => [m.userId, m])
    );

    for (const entry of entries) {
      if (entry.isAiVirtual) {
        const currentAi = currentAiMap.get(entry.userId);
        if (!currentAi) {
          notInServer++;
          continue;
        }
        if ((currentAi.nickname ?? null) === (entry.previousNickname ?? null)) {
          unchanged++;
          continue;
        }
        if (
          updateAiMemberNickname(guildId, entry.userId, entry.previousNickname)
        ) {
          updated++;
        }
        continue;
      }

      if (!fetched) {
        continue;
      }

      const member = fetched.get(entry.userId);
      if (!member) {
        notInServer++;
        continue;
      }
      if ((member.nickname ?? null) === (entry.previousNickname ?? null)) {
        unchanged++;
        continue;
      }
      if (!member.manageable) {
        skippedUnmanageable++;
        continue;
      }
      try {
        await member.setNickname(
          entry.previousNickname,
          `CHAOS FAMILY /oldname "${snapshot.name}" by ${actor}`
        );
        updated++;
        if (updated % 5 === 0) {
          await sleep(250);
        }
      } catch {
        failed++;
      }
    }

    const summary = `Restored ${updated} member(s) from snapshot "${snapshot.name}" (${unchanged} unchanged, ${skippedUnmanageable} protected, ${notInServer} left server, ${failed} failed).`;
    recordActivity({
      source,
      command: `/oldname ${snapshot.name} ${isAll ? 'all' : scopeClean}`,
      guildId: guild.id,
      guildName: guild.name,
      actor,
      summary,
      status: failed > 0 ? 'warning' : 'success',
    });

    return {
      ok: true,
      updated,
      unchanged,
      skippedUnmanageable,
      notInServer,
      failed,
      summary,
    };
  }

  private async handleAutocomplete(
    interaction: import('discord.js').AutocompleteInteraction
  ): Promise<void> {
    if (interaction.commandName !== 'oldname' || !interaction.guildId) {
      await interaction.respond([]);
      return;
    }
    const focused = interaction.options.getFocused().toLowerCase();
    const choices = listSnapshots(interaction.guildId)
      .filter((s) => s.name.toLowerCase().includes(focused))
      .slice(0, 25)
      .map((s) => ({
        name: `${s.name} (${s.memberCount} members)`,
        value: s.name,
      }));
    await interaction.respond(choices);
  }

  private async handleSlashCommand(
    interaction: ChatInputCommandInteraction
  ): Promise<void> {
    if (!interaction.guild || !interaction.guildId) {
      await interaction.reply({
        content: 'These commands can only be used inside a Discord server.',
        ephemeral: true,
      });
      return;
    }

    const guild = interaction.guild;
    const actor = interaction.user.tag;
    const commandName = interaction.commandName;

    try {
      if (commandName === 'emozy') {
        const hasPerm =
          interaction.memberPermissions?.has(
            PermissionFlagsBits.ManageGuildExpressions
          ) ||
          interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
        if (!hasPerm) {
          await interaction.reply({
            content:
              'You need the **Manage Expressions** permission to run `/emozy`.',
            ephemeral: true,
          });
          return;
        }

        const group = interaction.options.getSubcommandGroup(false);
        const sub = interaction.options.getSubcommand(true);

        if (group === 'remove' && sub === 'all') {
          await interaction.deferReply();
          await interaction.editReply({
            embeds: [
              new EmbedBuilder()
                .setColor(0xdc2626)
                .setTitle('CHAOS FAMILY — Removing All Server Emojis')
                .setDescription(
                  `Scanning and removing ALL custom emojis in **${guild.name}**...`
                ),
            ],
          });

          const result = await this.deleteAllEmojisFromGuild(
            guild.id,
            'all',
            actor,
            'discord',
            async (deleted, failedCount, total) => {
              await interaction.editReply({
                embeds: [
                  new EmbedBuilder()
                    .setColor(0xdc2626)
                    .setTitle('CHAOS FAMILY — Removing All Server Emojis')
                    .setDescription(
                      `Progress: **${deleted + failedCount}/${total}** in **${guild.name}**`
                    )
                    .addFields(
                      { name: 'Removed (Success)', value: `**${deleted}**`, inline: true },
                      { name: 'Failed', value: `**${failedCount}**`, inline: true },
                      { name: 'Total Target', value: `**${total}**`, inline: true }
                    ),
                ],
              });
            }
          );

          const finalEmbed = new EmbedBuilder()
            .setColor(result.failed > 0 ? 0xd97706 : 0x16a34a)
            .setTitle(
              `CHAOS FAMILY — ${result.deleted} Removed • ${result.failed} Failed`
            )
            .setDescription(result.summary)
            .addFields(
              { name: 'Removed (Success)', value: `**${result.deleted}**`, inline: true },
              { name: 'Failed', value: `**${result.failed}**`, inline: true },
              {
                name: 'Remaining in Server',
                value: `**${Math.max(0, result.totalBefore - result.deleted)}**`,
                inline: true,
              }
            )
            .setTimestamp();

          await interaction.editReply({ embeds: [finalEmbed] });
          return;
        }

        if (group === 'add' && sub === 'all') {
          const selectedPack = (
            interaction.options.getString('pack') ?? 'all'
          ).toLowerCase();

          await interaction.deferReply();
          await interaction.editReply({
            embeds: [
              new EmbedBuilder()
                .setColor(0x2563eb)
                .setTitle('CHAOS FAMILY — Adding Server Emojis')
                .setDescription(
                  `Uploading **${selectedPack.toUpperCase()}** pack emojis (PNG + animated GIF) to **${guild.name}**...`
                ),
            ],
          });

          const result = await this.addEmojisToGuild(
            guild.id,
            selectedPack,
            250,
            actor,
            'discord',
            async (stats) => {
              await interaction.editReply({
                embeds: [
                  new EmbedBuilder()
                    .setColor(stats.failed > 0 && stats.added === 0 ? 0xd97706 : 0x2563eb)
                    .setTitle('CHAOS FAMILY — Adding Server Emojis')
                    .setDescription(
                      `Uploading **${selectedPack.toUpperCase()}** to **${guild.name}** (${stats.processed}/${stats.target}) • Latest: \`:${stats.lastName}:\` (${stats.lastStatus})`
                    )
                    .addFields(
                      {
                        name: 'Added (Success)',
                        value: `**${stats.added}** (${stats.staticAdded} PNG + ${stats.animatedAdded} GIF)`,
                        inline: true,
                      },
                      { name: 'Failed', value: `**${stats.failed}**`, inline: true },
                      {
                        name: 'Already Existed',
                        value: `**${stats.skippedExisting}**`,
                        inline: true,
                      }
                    ),
                ],
              });
            }
          );

          const previewTags = result.addedNames
            .slice(0, 20)
            .map((n) => `\`:${n}:\``)
            .join(' ');
          const moreText =
            result.addedNames.length > 20
              ? `\n...plus **${result.addedNames.length - 20}** more added!`
              : '';

          await sleep(300);

          const finalEmbed = new EmbedBuilder()
            .setColor(
              result.added === 0 && result.failed > 0
                ? 0xdc2626
                : result.added === 0 || result.failed > 0
                ? 0xd97706
                : 0x16a34a
            )
            .setTitle(
              `CHAOS FAMILY — ${result.added} Added • ${result.failed} Failed`
            )
            .setDescription(
              `${result.summary}${previewTags ? `\n\n${previewTags}${moreText}` : ''}`
            )
            .addFields(
              {
                name: 'Added (Success)',
                value: `**${result.added}** (${result.staticAdded ?? 0} PNG + ${result.animatedAdded ?? 0} GIF)`,
                inline: true,
              },
              { name: 'Failed', value: `**${result.failed}**`, inline: true },
              {
                name: 'Already Existed',
                value: `**${result.skippedExisting}**`,
                inline: true,
              },
              {
                name: 'Free Slots Before Run',
                value: `**${result.availableSlotsBefore}** (Max ${result.maxSlots}/type)`,
                inline: true,
              }
            )
            .setFooter({
              text: `Server Emoji Cap: ${result.maxSlots} static + ${result.maxSlots} animated GIF slots.`,
            })
            .setTimestamp();

          await interaction.editReply({ embeds: [finalEmbed] });
          return;
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      recordActivity({
        source: 'discord',
        command: `/${commandName}`,
        guildId: guild.id,
        guildName: guild.name,
        actor,
        summary: message,
        status: 'error',
      });
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({ content: `Error: ${message}` });
      } else {
        await interaction.reply({ content: `Error: ${message}`, ephemeral: true });
      }
    }
  }
}

export const discordBot = new ChaosDiscordBotService();
