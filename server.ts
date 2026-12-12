import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import {
  claimFirstRunPasscode,
  getAuthState,
  requireAdminAuth,
  verifyPasscodeLogin,
} from './src/server/auth.ts';
import { discordBot } from './src/server/bot.ts';
import {
  deleteSnapshot,
  getLatestScan,
  listActivity,
  listSnapshots,
} from './src/server/storage.ts';
import {
  listEmojiCatalog,
  renderEmojiPng,
  type EmojiCategory,
} from './src/server/emojiPack.ts';
import {
  fetchLiveEmojiPack,
  type LivePackCategory,
} from './src/server/liveEmojiPacks.ts';
import {
  getGithubEmojiAsset,
  getGithubPackSummaries,
  listGithubPackEmojis,
} from './src/server/githubEmojiPacks.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function isValidSnowflake(id: string): boolean {
  return /^\d{15,22}$/.test(id);
}

const SLASH_COMMANDS_CATALOG = [
  {
    name: '/emozy add all',
    usage: '/emozy add all',
    description:
      'Installs crazy animated GIFs + unique static PNG meme & CHAOS emojis up to your server limits.',
  },
  {
    name: '/emozy remove all',
    usage: '/emozy remove all',
    description:
      'Removes ALL custom emojis from your Discord server (including ones you added earlier).',
  },
];

async function bootstrap(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'chaos-family-bot' });
  });

  app.get('/api/auth/state', (req, res) => {
    res.json(getAuthState(req));
  });

  app.post('/api/auth/claim', (req, res) => {
    const passcode =
      typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const result = claimFirstRunPasscode(passcode);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ token: result.token });
  });

  app.post('/api/auth/login', (req, res) => {
    const passcode =
      typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const result = verifyPasscodeLogin(passcode);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    res.json({ token: result.token });
  });

  app.get('/api/bot/status', (_req, res) => {
    res.json(discordBot.getStatus());
  });

  app.get('/api/bot/commands', (_req, res) => {
    res.json(SLASH_COMMANDS_CATALOG);
  });

  app.get('/api/guilds', requireAdminAuth, (_req, res) => {
    res.json(discordBot.listGuilds());
  });

  app.get('/api/guilds/:guildId/scan', requireAdminAuth, (req, res) => {
    const { guildId } = req.params;
    if (!isValidSnowflake(guildId)) {
      res.status(400).json({ error: 'Invalid Discord server ID.' });
      return;
    }
    const scan = getLatestScan(guildId);
    res.json(scan);
  });

  app.post('/api/guilds/:guildId/scan', requireAdminAuth, async (req, res) => {
    const { guildId } = req.params;
    if (!isValidSnowflake(guildId)) {
      res.status(400).json({ error: 'Invalid Discord server ID.' });
      return;
    }
    try {
      const result = await discordBot.scanGuild(
        guildId,
        'Dashboard Admin',
        'dashboard'
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Scan failed.',
      });
    }
  });

  app.post('/api/guilds/:guildId/save', requireAdminAuth, async (req, res) => {
    const { guildId } = req.params;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!isValidSnowflake(guildId)) {
      res.status(400).json({ error: 'Invalid Discord server ID.' });
      return;
    }
    if (!name || name.length > 64) {
      res
        .status(400)
        .json({ error: 'Provide a snapshot name between 1 and 64 characters.' });
      return;
    }
    try {
      const snapshot = await discordBot.saveSnapshotForGuild(
        guildId,
        name,
        'Dashboard Admin',
        'dashboard'
      );
      res.json(snapshot);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Snapshot save failed.',
      });
    }
  });

  app.post('/api/guilds/:guildId/change', requireAdminAuth, async (req, res) => {
    const { guildId } = req.params;
    const nickname =
      typeof req.body?.nickname === 'string' && req.body.nickname.trim()
        ? req.body.nickname.trim().slice(0, 32)
        : 'LEGEND FOR SAHP';
    const target =
      typeof req.body?.target === 'string' && req.body.target.trim()
        ? req.body.target.trim()
        : 'all';

    if (!isValidSnowflake(guildId)) {
      res.status(400).json({ error: 'Invalid Discord server ID.' });
      return;
    }
    try {
      const result = await discordBot.changeGuildNicknames(
        guildId,
        nickname,
        target,
        'Dashboard Admin',
        'dashboard'
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Nickname update failed.',
      });
    }
  });

  app.post(
    '/api/guilds/:guildId/oldname',
    requireAdminAuth,
    async (req, res) => {
      const { guildId } = req.params;
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      const target =
        typeof req.body?.target === 'string' && req.body.target.trim()
          ? req.body.target.trim()
          : 'all';

      if (!isValidSnowflake(guildId)) {
        res.status(400).json({ error: 'Invalid Discord server ID.' });
        return;
      }
      if (!name) {
        res.status(400).json({ error: 'Snapshot name is required.' });
        return;
      }
      try {
        const result = await discordBot.restoreOldNamesForGuild(
          guildId,
          name,
          target,
          'Dashboard Admin',
          'dashboard'
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Restore failed.',
        });
      }
    }
  );

  app.post(
    '/api/guilds/:guildId/ai-start',
    requireAdminAuth,
    async (req, res) => {
      const { guildId } = req.params;
      if (!isValidSnowflake(guildId)) {
        res.status(400).json({ error: 'Invalid Discord server ID.' });
        return;
      }
      const rawCount = Number(req.body?.count);
      const count = Number.isFinite(rawCount)
        ? Math.max(1, Math.min(10, Math.floor(rawCount)))
        : 5;
      try {
        const createdResult = await discordBot.spawnAiMembersForGuild(
          guildId,
          count,
          'Dashboard Admin',
          'dashboard'
        );
        const scan = await discordBot.scanGuild(
          guildId,
          'Dashboard Admin',
          'dashboard'
        );
        res.json({ ...createdResult, scan });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to generate AI members.',
        });
      }
    }
  );

  app.delete(
    '/api/guilds/:guildId/ai-members',
    requireAdminAuth,
    async (req, res) => {
      const { guildId } = req.params;
      if (!isValidSnowflake(guildId)) {
        res.status(400).json({ error: 'Invalid Discord server ID.' });
        return;
      }
      try {
        const removed = discordBot.clearAiMembersForGuild(
          guildId,
          'Dashboard Admin',
          'dashboard'
        );
        res.json({ ok: true, removed });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Failed to clear AI members.',
        });
      }
    }
  );

  app.get('/api/emojis/catalog', (req, res) => {
    const rawCat =
      typeof req.query.category === 'string'
        ? req.query.category.toLowerCase()
        : 'all';
    const valid: EmojiCategory[] = [
      'all',
      'chaos',
      'crazy',
      'kid',
      'dump',
      'edgy',
      'gaming',
    ];
    const cat: EmojiCategory = valid.includes(rawCat as EmojiCategory)
      ? (rawCat as EmojiCategory)
      : 'all';
    res.json(listEmojiCatalog(cat));
  });

  app.get('/api/emojis/github-packs', async (req, res) => {
    const rawPack =
      typeof req.query.pack === 'string'
        ? req.query.pack.toLowerCase()
        : 'all';
    try {
      const [summaries, items] = await Promise.all([
        getGithubPackSummaries(),
        listGithubPackEmojis(rawPack),
      ]);
      res.json({ summaries, items });
    } catch {
      res.json({ summaries: [], items: [] });
    }
  });

  app.get('/api/emojis/github-preview/:id', async (req, res) => {
    const id = req.params.id;
    if (!/^[a-z0-9_-]{2,80}$/.test(id)) {
      res.status(400).json({ error: 'Invalid emoji ID.' });
      return;
    }
    const asset = await getGithubEmojiAsset(id);
    if (!asset) {
      res.status(404).json({ error: 'Emoji not found.' });
      return;
    }
    res.setHeader('Content-Type', asset.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(asset.buffer);
  });

  app.get('/api/emojis/live', async (req, res) => {
    const rawPack =
      typeof req.query.pack === 'string'
        ? req.query.pack.toLowerCase()
        : 'all';
    const validPacks: LivePackCategory[] = [
      'all',
      'gif',
      'pepe',
      'cat',
      'meme',
      'crazy',
      'anime',
      'gaming',
    ];
    const pack: LivePackCategory = validPacks.includes(rawPack as LivePackCategory)
      ? (rawPack as LivePackCategory)
      : 'all';
    const search =
      typeof req.query.search === 'string' ? req.query.search.slice(0, 40) : '';
    try {
      const items = await fetchLiveEmojiPack(pack, search);
      res.json({ items });
    } catch {
      res.json({ items: [] });
    }
  });

  app.get('/api/emojis/preview/:name', (req, res) => {
    const name = req.params.name;
    if (!/^[a-z0-9_]{2,32}$/.test(name)) {
      res.status(400).json({ error: 'Invalid emoji name.' });
      return;
    }
    try {
      const rendered = renderEmojiPng(name);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(rendered.buffer);
    } catch {
      res.status(404).json({ error: 'Emoji not found.' });
    }
  });

  app.post(
    '/api/guilds/:guildId/addemozy',
    requireAdminAuth,
    async (req, res) => {
      const { guildId } = req.params;
      if (!isValidSnowflake(guildId)) {
        res.status(400).json({ error: 'Invalid Discord server ID.' });
        return;
      }
      const rawCat =
        typeof req.body?.category === 'string'
          ? req.body.category.toLowerCase()
          : 'all';
      const valid = new Set([
        'all',
        'live_all',
        'live_gif',
        'live_pepe',
        'live_cat',
        'live_meme',
        'live_crazy',
        'live_anime',
        'live_gaming',
        'chaos',
        'crazy',
        'kid',
        'dump',
        'edgy',
        'gaming',
      ]);
      const category = valid.has(rawCat) ? rawCat : 'all';
      const search =
        typeof req.body?.search === 'string'
          ? req.body.search.trim().slice(0, 40)
          : '';
      const rawLimit = Number(req.body?.limit);
      const limit = Number.isFinite(rawLimit)
        ? Math.max(1, Math.min(250, Math.floor(rawLimit)))
        : 250;

      try {
        const result = await discordBot.addEmojisToGuild(
          guildId,
          category,
          limit,
          'Dashboard Admin',
          'dashboard',
          undefined,
          search
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to install emojis to server.',
        });
      }
    }
  );

  app.post(
    '/api/guilds/:guildId/emojis/github-single',
    requireAdminAuth,
    async (req, res) => {
      const { guildId } = req.params;
      if (!isValidSnowflake(guildId)) {
        res.status(400).json({ error: 'Invalid Discord server ID.' });
        return;
      }
      const assetId =
        typeof req.body?.id === 'string' ? req.body.id.trim() : '';
      if (!/^[a-z0-9_-]{2,80}$/.test(assetId)) {
        res.status(400).json({ error: 'Invalid emoji asset ID.' });
        return;
      }
      try {
        const result = await discordBot.addSingleGithubEmojiToGuild(
          guildId,
          assetId,
          'Dashboard Admin',
          'dashboard'
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error ? err.message : 'Failed to add emoji.',
        });
      }
    }
  );

  app.post(
    '/api/guilds/:guildId/addemozy-live',
    requireAdminAuth,
    async (req, res) => {
      const { guildId } = req.params;
      if (!isValidSnowflake(guildId)) {
        res.status(400).json({ error: 'Invalid Discord server ID.' });
        return;
      }
      const rawPack =
        typeof req.body?.pack === 'string'
          ? req.body.pack.toLowerCase()
          : 'all';
      const validPacks: LivePackCategory[] = [
        'all',
        'gif',
        'pepe',
        'cat',
        'meme',
        'crazy',
        'anime',
        'gaming',
      ];
      const pack: LivePackCategory = validPacks.includes(
        rawPack as LivePackCategory
      )
        ? (rawPack as LivePackCategory)
        : 'all';
      const search =
        typeof req.body?.search === 'string'
          ? req.body.search.trim().slice(0, 40)
          : '';
      const rawLimit = Number(req.body?.limit);
      const limit = Number.isFinite(rawLimit)
        ? Math.max(1, Math.min(250, Math.floor(rawLimit)))
        : 250;

      try {
        const customItems = Array.isArray(req.body?.items)
          ? req.body.items
          : null;
        const items =
          customItems && customItems.length > 0
            ? customItems.slice(0, 250)
            : await fetchLiveEmojiPack(pack, search);
        const label = search
          ? `Live Search (${search})`
          : `Live Pack (${pack})`;
        const result = await discordBot.addLiveEmojisToGuild(
          guildId,
          items,
          limit,
          'Dashboard Admin',
          'dashboard',
          undefined,
          label
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to install live community emojis.',
        });
      }
    }
  );

  app.delete(
    '/api/guilds/:guildId/emojis',
    requireAdminAuth,
    async (req, res) => {
      const { guildId } = req.params;
      if (!isValidSnowflake(guildId)) {
        res.status(400).json({ error: 'Invalid Discord server ID.' });
        return;
      }
      const rawScope =
        typeof req.query.scope === 'string'
          ? req.query.scope.toLowerCase()
          : typeof req.body?.scope === 'string'
          ? req.body.scope.toLowerCase()
          : 'all';
      const scope: 'all' | 'pack' = rawScope === 'pack' ? 'pack' : 'all';

      try {
        const result = await discordBot.deleteAllEmojisFromGuild(
          guildId,
          scope,
          'Dashboard Admin',
          'dashboard'
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to delete emojis from server.',
        });
      }
    }
  );

  app.post(
    '/api/guilds/:guildId/emojis/import-zip',
    requireAdminAuth,
    express.raw({
      type: [
        'application/zip',
        'application/x-zip-compressed',
        'application/octet-stream',
      ],
      limit: '15mb',
    }),
    async (req, res) => {
      const { guildId } = req.params;
      if (!isValidSnowflake(guildId)) {
        res.status(400).json({ error: 'Invalid Discord server ID.' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Upload a valid .zip emoji pack file.' });
        return;
      }
      try {
        const result = await discordBot.importEmojiZipToGuild(
          guildId,
          req.body,
          'Dashboard Admin',
          'dashboard'
        );
        res.json(result);
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Failed to import emoji ZIP pack.',
        });
      }
    }
  );

  app.get('/api/snapshots', requireAdminAuth, (req, res) => {
    const guildId =
      typeof req.query.guildId === 'string' ? req.query.guildId : undefined;
    if (guildId && !isValidSnowflake(guildId)) {
      res.status(400).json({ error: 'Invalid Discord server ID.' });
      return;
    }
    res.json(listSnapshots(guildId));
  });

  app.delete(
    '/api/snapshots/:guildId/:snapshotId',
    requireAdminAuth,
    (req, res) => {
      const { guildId, snapshotId } = req.params;
      if (!isValidSnowflake(guildId)) {
        res.status(400).json({ error: 'Invalid Discord server ID.' });
        return;
      }
      const deleted = deleteSnapshot(guildId, snapshotId);
      if (!deleted) {
        res.status(404).json({ error: 'Snapshot not found.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  app.get('/api/activity', requireAdminAuth, (_req, res) => {
    res.json(listActivity(50));
  });

  app.post('/api/bot/sync-profile', requireAdminAuth, async (_req, res) => {
    const result = await discordBot.syncBotProfile();
    if (!result.ok) {
      res.status(400).json({ error: result.message });
      return;
    }
    res.json(result);
  });

  app.post('/api/bot/reconnect', requireAdminAuth, async (_req, res) => {
    await discordBot.reconnect();
    res.json(discordBot.getStatus());
  });

  app.post('/api/bot/stop', requireAdminAuth, async (_req, res) => {
    await discordBot.stop();
    res.json(discordBot.getStatus());
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const publicDir = path.resolve(process.cwd(), 'public');
    if (fs.existsSync(publicDir)) {
      app.use(express.static(publicDir));
    }
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[CHAOS FAMILY] Server listening on http://0.0.0.0:${PORT}`);
    discordBot.start().catch((err) => {
      console.error('[CHAOS FAMILY] Startup bot error:', err);
    });
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
