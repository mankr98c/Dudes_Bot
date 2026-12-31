const db = require('../db');

async function getBadgesForUser(guildId, userId, xpData = null) {
  const badges = [];
  if (!db.isDBReady()) return badges;

  try {
    const [xpRes, repRes, profRes, quoteRes, matchRes] = await Promise.all([
      xpData ? Promise.resolve({ rows: [xpData] }) : db.query('SELECT xp, level, messages, voice_minutes FROM user_xp WHERE guild_id = $1 AND user_id = $2', [guildId, userId]),
      db.query('SELECT rep FROM user_rep WHERE guild_id = $1 AND user_id = $2', [guildId, userId]),
      db.query('SELECT 1 FROM user_profiles WHERE guild_id = $1 AND user_id = $2 LIMIT 1', [guildId, userId]),
      db.query('SELECT COUNT(*)::int AS c FROM quotes WHERE guild_id = $1 AND added_by = $2', [guildId, userId]),
      db.query("SELECT COUNT(*)::int AS c FROM matches WHERE guild_id = $1 AND result = 'win' AND recorded_by = $2", [guildId, userId])
    ]);

    const xp = xpRes.rows[0] || {};
    const rep = Number(repRes.rows[0]?.rep || 0);
    const msgs = Number(xp.messages || 0);
    const vcMins = Number(xp.voice_minutes || 0);
    const lvl = Number(xp.level || 0);
    const quotes = Number(quoteRes.rows[0]?.c || 0);
    const wins = Number(matchRes.rows[0]?.c || 0);

    if (lvl >= 10) badges.push('🔥 Veteran');
    else if (lvl >= 5) badges.push('⭐ Regular');
    if (vcMins >= 600) badges.push('👑 VC King');
    else if (vcMins >= 60) badges.push('🎙️ VC Regular');
    if (msgs >= 100) badges.push('🗣️ Chatterbox');
    if (profRes.rows[0]) badges.push('🎮 Carded Up');
    if (quotes >= 1) badges.push('📖 Lore Keeper');
    if (wins >= 1) badges.push('🏆 Clutch Master');
    if (rep >= 3) badges.push('🤝 Good Teammate');
  } catch (err) {
    console.warn('[BADGES WARN]', err.message);
  }
  return badges;
}

module.exports = { getBadgesForUser };
