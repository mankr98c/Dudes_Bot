const http = require('http');
const fs = require('fs');
const path = require('path');
const db = require('../db');
const { getSettings } = require('../utils/settings');

let server = null;

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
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

      if (url.pathname === '/api/overview') {
        if (!guild) return sendJson(res, 200, { name: 'THE DUDES', members: 0, online: 0, dbReady: db.isDBReady() });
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
        return sendJson(res, 200, {
          name: guild.name,
          icon: guild.iconURL({ size: 128 }),
          members: guild.memberCount,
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
          levelRoles: Boolean(settings.level_roles_enabled)
        });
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
        const rows = await Promise.all(r.rows.map(async row => ({
          ...row,
          name: await resolveDisplayName(guild, row.user_id)
        })));
        return sendJson(res, 200, rows);
      }

      if (url.pathname === '/api/profiles') {
        if (!db.isDBReady() || !guildId) return sendJson(res, 200, []);
        const r = await db.query('SELECT * FROM user_profiles WHERE guild_id = $1 ORDER BY updated_at DESC LIMIT 30', [guildId]);
        const rows = await Promise.all(r.rows.map(async row => ({
          ...row,
          name: await resolveDisplayName(guild, row.user_id)
        })));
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

module.exports = { startDashboard };
