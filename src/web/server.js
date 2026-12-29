const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PermissionFlagsBits } = require('discord.js');
const db = require('../db');
const { getSettings, updateSetting } = require('../utils/settings');

let server = null;

// Ephemeral fallback secret if SESSION_SECRET isn't set
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(JSON.stringify(data));
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie;
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function signSession(payload) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySession(token) {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (data.exp && Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > 64 * 1024) {
        reject(new Error('Body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

function getBaseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/$/, '');
  if (process.env.RAILWAY_PUBLIC_DOMAIN) return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`;
  const proto = req.headers['x-forwarded-proto'] || 'http';
  return `${proto}://${req.headers.host || 'localhost:3000'}`;
}

function checkAdmin(req, guild) {
  // 1. Optional DASHBOARD_ADMIN_KEY header fallback
  const adminKey = process.env.DASHBOARD_ADMIN_KEY;
  if (adminKey) {
    const provided = req.headers['x-admin-key'] || '';
    if (provided && provided.length === adminKey.length &&
      crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(adminKey))) {
      return { ok: true, user: { username: 'Admin Key', via: 'key' } };
    }
  }

  // 2. Signed Discord OAuth2 session cookie
  const cookies = parseCookies(req);
  const sess = verifySession(cookies.dudes_sess);
  if (sess && sess.userId) {
    const member = guild?.members?.cache?.get(sess.userId);
    const isAdmin = guild && (
      guild.ownerId === sess.userId ||
      member?.permissions?.has(PermissionFlagsBits.ManageGuild) ||
      member?.permissions?.has(PermissionFlagsBits.Administrator)
    );
    if (isAdmin) return { ok: true, user: { username: sess.username, id: sess.userId, via: 'discord' } };
  }
  return { ok: false, user: null };
}

async function resolveDisplayName(guild, userId) {
  if (!guild || !userId) return userId || 'Unknown';
  const cached = guild.members.cache.get(userId);
  if (cached) return cached.displayName;
  const user = guild.client.users.cache.get(userId);
  if (user) return user.username;
  return `User ${String(userId).slice(-4)}`;
}

function getPrimaryGuild(client) {
  const configured = process.env.GUILD_ID;
  if (configured && client.guilds.cache.has(configured)) {
    return client.guilds.cache.get(configured);
  }
  return client.guilds.cache.first() || null;
}

function startDashboard(client) {
  if (server) return;
  const port = Number(process.env.PORT || 3000);
  const indexHtmlPath = path.join(__dirname, 'public', 'index.html');

  server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const guild = getPrimaryGuild(client);
      const guildId = guild?.id;

      if (url.pathname === '/health') {
        return sendJson(res, 200, { ok: true, db: db.isDBReady(), bot: client.user?.tag || null });
      }

      // ---- Discord OAuth2 Routes ----
      if (url.pathname === '/auth/login') {
        const clientId = process.env.CLIENT_ID;
        const secret = process.env.DISCORD_CLIENT_SECRET;
        if (!clientId || !secret) {
          return sendJson(res, 501, { error: 'Set DISCORD_CLIENT_SECRET in Railway variables to enable Discord OAuth2 login.' });
        }
        const redirectUri = `${getBaseUrl(req)}/auth/callback`;
        const authUrl = `https://discord.com/api/oauth2/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=identify`;
        res.writeHead(302, { Location: authUrl });
        return res.end();
      }

      if (url.pathname === '/auth/callback') {
        const code = url.searchParams.get('code');
        const clientId = process.env.CLIENT_ID;
        const secret = process.env.DISCORD_CLIENT_SECRET;
        if (!code || !clientId || !secret) {
          res.writeHead(302, { Location: '/?auth=missing' });
          return res.end();
        }
        const redirectUri = `${getBaseUrl(req)}/auth/callback`;
        const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: clientId,
            client_secret: secret,
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirectUri
          })
        });
        const tok = await tokenRes.json();
        if (!tok.access_token) {
          res.writeHead(302, { Location: '/?auth=failed' });
          return res.end();
        }
        const userRes = await fetch('https://discord.com/api/users/@me', {
          headers: { Authorization: `Bearer ${tok.access_token}` }
        });
        const user = await userRes.json();
        if (!user.id) {
          res.writeHead(302, { Location: '/?auth=failed' });
          return res.end();
        }
        const cookieVal = signSession({
          userId: user.id,
          username: user.global_name || user.username,
          exp: Date.now() + 7 * 24 * 60 * 60 * 1000
        });
        res.writeHead(302, {
          Location: '/?auth=ok',
          'Set-Cookie': `dudes_sess=${encodeURIComponent(cookieVal)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`
        });
        return res.end();
      }

      if (url.pathname === '/auth/logout' && req.method === 'POST') {
        return sendJson(res, 200, { ok: true }, {
          'Set-Cookie': 'dudes_sess=; Path=/; HttpOnly; Max-Age=0'
        });
      }

      // ---- Public API Routes ----
      if (url.pathname === '/api/overview') {
        if (!guild) return sendJson(res, 200, { name: 'THE DUDES', members: 0, dbReady: db.isDBReady() });
        const [matchesRes, quotesRes, strikesRes, eventsRes, gwRes] = db.isDBReady()
          ? await Promise.all([
              db.query('SELECT COUNT(*)::int AS c FROM matches WHERE guild_id = $1', [guildId]),
              db.query('SELECT COUNT(*)::int AS c FROM quotes WHERE guild_id = $1', [guildId]),
              db.query('SELECT COUNT(*)::int AS c FROM strikes WHERE guild_id = $1', [guildId]),
              db.query('SELECT COUNT(*)::int AS c FROM events WHERE guild_id = $1 AND started = FALSE', [guildId]),
              db.query('SELECT COUNT(*)::int AS c FROM giveaways WHERE guild_id = $1 AND ended = FALSE', [guildId])
            ])
          : [{ rows: [{ c: 0 }] }, { rows: [{ c: 0 }] }, { rows: [{ c: 0 }] }, { rows: [{ c: 0 }] }, { rows: [{ c: 0 }] }];

        const settings = await getSettings(guildId);
        const voiceMembers = guild.voiceStates.cache.filter(vs => vs.channelId && !vs.member?.user?.bot).size;

        return sendJson(res, 200, {
          name: guild.name,
          icon: guild.iconURL({ size: 128 }),
          members: guild.memberCount,
          inVoice: voiceMembers,
          boosts: guild.premiumSubscriptionCount || 0,
          channels: guild.channels.cache.size,
          roles: guild.roles.cache.size,
          dbReady: db.isDBReady(),
          matches: matchesRes.rows[0]?.c || 0,
          quotes: quotesRes.rows[0]?.c || 0,
          strikes: strikesRes.rows[0]?.c || 0,
          upcomingEvents: eventsRes.rows[0]?.c || 0,
          activeGiveaways: gwRes.rows[0]?.c || 0,
          automod: Boolean(settings.automod_enabled),
          genshinRegion: (settings.genshin_region || 'asia').toUpperCase(),
          levelRoles: Boolean(settings.level_roles_enabled),
          oauthEnabled: Boolean(process.env.DISCORD_CLIENT_SECRET),
          adminKeyEnabled: Boolean(process.env.DASHBOARD_ADMIN_KEY)
        });
      }

      if (url.pathname === '/api/live') {
        if (!guild) return sendJson(res, 200, { voice: [], lfgs: [] });
        const voiceByChannel = {};
        for (const vs of guild.voiceStates.cache.values()) {
          if (!vs.channelId || vs.member?.user?.bot) continue;
          const chName = vs.channel?.name || 'Voice';
          voiceByChannel[chName] ||= [];
          voiceByChannel[chName].push(vs.member?.displayName || 'Member');
        }
        const voice = Object.entries(voiceByChannel).map(([channel, members]) => ({ channel, members }));

        let lfgs = [];
        if (db.isDBReady()) {
          const r = await db.query(
            `SELECT game, icon, host_id, total_capacity, members, activity, expires_at
             FROM lfg_sessions WHERE guild_id = $1 AND status IN ('open','full') AND expires_at > $2
             ORDER BY created_at DESC LIMIT 10`,
            [guildId, Date.now()]
          );
          lfgs = await Promise.all(r.rows.map(async row => {
            const mArr = Array.isArray(row.members) ? row.members : JSON.parse(row.members || '[]');
            return {
              game: row.game,
              icon: row.icon,
              host: await resolveDisplayName(guild, row.host_id),
              current: mArr.length,
              capacity: Number(row.total_capacity),
              activity: row.activity,
              expiresAt: Number(row.expires_at)
            };
          }));
        }
        return sendJson(res, 200, { voice, lfgs });
      }

      if (url.pathname === '/api/leaderboard') {
        if (!db.isDBReady() || !guildId) return sendJson(res, 200, []);
        const sort = url.searchParams.get('sort') === 'voice' ? 'voice_minutes' : 'xp';
        const r = await db.query(
          `SELECT user_id, xp, level, messages, voice_minutes
           FROM user_xp WHERE guild_id = $1 AND ${sort} > 0
           ORDER BY ${sort} DESC LIMIT 15`,
          [guildId]
        );
        const rows = await Promise.all(r.rows.map(async row => ({ ...row, name: await resolveDisplayName(guild, row.user_id) })));
        return sendJson(res, 200, rows);
      }

      if (url.pathname === '/api/profiles') {
        if (!db.isDBReady() || !guildId) return sendJson(res, 200, []);
        const r = await db.query('SELECT * FROM user_profiles WHERE guild_id = $1 ORDER BY updated_at DESC LIMIT 30', [guildId]);
        const rows = await Promise.all(r.rows.map(async row => ({ ...row, name: await resolveDisplayName(guild, row.user_id) })));
        return sendJson(res, 200, rows);
      }

      if (url.pathname === '/api/events') {
        if (!db.isDBReady() || !guildId) return sendJson(res, 200, []);
        const r = await db.query(
          'SELECT title, category, note, starts_at, going, maybe, started FROM events WHERE guild_id = $1 ORDER BY starts_at DESC LIMIT 12',
          [guildId]
        );
        return sendJson(res, 200, r.rows.map(ev => ({
          title: ev.title,
          category: ev.category,
          note: ev.note,
          startsAt: Number(ev.starts_at),
          goingCount: Array.isArray(ev.going) ? ev.going.length : 0,
          maybeCount: Array.isArray(ev.maybe) ? ev.maybe.length : 0,
          started: Boolean(ev.started)
        })));
      }

      if (url.pathname === '/api/giveaways') {
        if (!db.isDBReady() || !guildId) return sendJson(res, 200, []);
        const r = await db.query(
          'SELECT prize, winners_count, entries, ends_at, ended FROM giveaways WHERE guild_id = $1 ORDER BY created_at DESC LIMIT 10',
          [guildId]
        );
        return sendJson(res, 200, r.rows.map(g => ({
          prize: g.prize,
          winnersCount: Number(g.winners_count),
          entryCount: Array.isArray(g.entries) ? g.entries.length : 0,
          endsAt: Number(g.ends_at),
          ended: Boolean(g.ended)
        })));
      }

      if (url.pathname === '/api/quotes') {
        if (!db.isDBReady() || !guildId) return sendJson(res, 200, []);
        const r = await db.query('SELECT id, author_id, content, created_at FROM quotes WHERE guild_id = $1 ORDER BY id DESC LIMIT 15', [guildId]);
        const rows = await Promise.all(r.rows.map(async q => ({
          id: q.id,
          content: q.content,
          author: q.author_id ? await resolveDisplayName(guild, q.author_id) : 'Unknown',
          createdAt: Number(q.created_at)
        })));
        return sendJson(res, 200, rows);
      }

      if (url.pathname === '/api/matches') {
        if (!db.isDBReady() || !guildId) return sendJson(res, 200, []);
        const r = await db.query('SELECT game, result, score, notes, created_at FROM matches WHERE guild_id = $1 ORDER BY id DESC LIMIT 15', [guildId]);
        return sendJson(res, 200, r.rows);
      }

      // ---- Protected Admin API Routes ----
      if (url.pathname === '/api/admin/me') {
        const auth = checkAdmin(req, guild);
        return sendJson(res, 200, {
          authenticated: auth.ok,
          user: auth.user,
          oauthEnabled: Boolean(process.env.DISCORD_CLIENT_SECRET),
          adminKeyEnabled: Boolean(process.env.DASHBOARD_ADMIN_KEY)
        });
      }

      if (url.pathname.startsWith('/api/admin/')) {
        const auth = checkAdmin(req, guild);
        if (!auth.ok) return sendJson(res, 401, { error: 'Admin authentication required.' });

        if (url.pathname === '/api/admin/overview' && req.method === 'GET') {
          const settings = await getSettings(guildId);
          const [feedsRes, strikesRes] = db.isDBReady()
            ? await Promise.all([
                db.query('SELECT id, kind, label, channel_id FROM tracked_feeds WHERE guild_id = $1 ORDER BY id ASC', [guildId]),
                db.query('SELECT id, user_id, rule, reason, created_at FROM strikes WHERE guild_id = $1 ORDER BY id DESC LIMIT 15', [guildId])
              ])
            : [{ rows: [] }, { rows: [] }];

          const strikes = await Promise.all(strikesRes.rows.map(async s => ({
            ...s,
            name: await resolveDisplayName(guild, s.user_id)
          })));

          return sendJson(res, 200, {
            settings: {
              automod_enabled: Boolean(settings.automod_enabled),
              level_roles_enabled: Boolean(settings.level_roles_enabled),
              genshin_region: settings.genshin_region || 'asia',
              starboard_threshold: Number(settings.starboard_threshold || 3)
            },
            feeds: feedsRes.rows,
            strikes
          });
        }

        if (url.pathname === '/api/admin/settings' && req.method === 'POST') {
          const body = await readJsonBody(req);
          if (typeof body.automod_enabled === 'boolean') {
            await updateSetting(guildId, 'automod_enabled', body.automod_enabled);
          }
          if (typeof body.level_roles_enabled === 'boolean') {
            await updateSetting(guildId, 'level_roles_enabled', body.level_roles_enabled);
          }
          if (['asia', 'eu', 'na'].includes(body.genshin_region)) {
            await updateSetting(guildId, 'genshin_region', body.genshin_region);
          }
          if (Number.isInteger(body.starboard_threshold) && body.starboard_threshold >= 2 && body.starboard_threshold <= 20) {
            await updateSetting(guildId, 'starboard_threshold', body.starboard_threshold);
          }
          return sendJson(res, 200, { ok: true, settings: await getSettings(guildId) });
        }

        if (url.pathname.startsWith('/api/admin/feeds/') && req.method === 'DELETE') {
          const id = parseInt(url.pathname.split('/').pop(), 10);
          if (!Number.isNaN(id) && db.isDBReady()) {
            await db.query('DELETE FROM tracked_feeds WHERE id = $1 AND guild_id = $2', [id, guildId]);
          }
          return sendJson(res, 200, { ok: true });
        }
      }

      if (url.pathname === '/' || url.pathname === '/index.html') {
        const html = fs.readFileSync(indexHtmlPath, 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(html);
      }

      res.writeHead(404);
      res.end('Not Found');
    } catch (err) {
      console.error('[WEB ERROR]', err.message);
      sendJson(res, 500, { error: 'Internal server error' });
    }
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`[WEB ONLINE] THE DUDES Dashboard listening on port ${port}`);
  });
}

function stopDashboard() {
  return new Promise(resolve => {
    if (!server) return resolve();
    server.close(() => {
      server = null;
      resolve();
    });
  });
}

module.exports = { startDashboard, stopDashboard };
