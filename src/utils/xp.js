const db = require('../db');
const config = require('../config');
const { getSettings } = require('./settings');

// In-memory fallback map when DB isn't connected
const memoryXP = new Map();

function levelFromXP(xp) {
  return Math.floor(0.1 * Math.sqrt(Math.max(0, xp)));
}

function xpForLevel(level) {
  return level * level * 100;
}

function progressBar(current, total, length = 12) {
  const ratio = total > 0 ? Math.min(1, Math.max(0, current / total)) : 0;
  const filled = Math.round(ratio * length);
  return '█'.repeat(filled) + '░'.repeat(length - filled);
}

async function getUserXP(guildId, userId) {
  if (db.isDBReady()) {
    const res = await db.query(
      'SELECT * FROM user_xp WHERE guild_id = $1 AND user_id = $2',
      [guildId, userId]
    );
    if (res.rows[0]) return res.rows[0];
  } else {
    const key = `${guildId}:${userId}`;
    if (memoryXP.has(key)) return memoryXP.get(key);
  }
  return {
    guild_id: guildId,
    user_id: userId,
    xp: 0,
    level: 0,
    messages: 0,
    voice_minutes: 0,
    last_xp_at: 0
  };
}

async function syncLevelRoles(member, level) {
  if (!member || !member.guild) return [];
  const settings = await getSettings(member.guild.id);
  if (!settings.level_roles_enabled) return [];

  const unlocked = [];
  const guild = member.guild;
  const botMember = guild.members.me;
  if (!botMember || !botMember.permissions.has('ManageRoles')) return [];

  for (const tier of config.levelTiers) {
    if (level < tier.level) continue;
    let role = guild.roles.cache.find(r => !r.managed && r.name === tier.name);
    if (!role) {
      try {
        role = await guild.roles.create({
          name: tier.name,
          colors: { primaryColor: tier.color },
          reason: 'Auto-created level tier role by THE DUDES Bot'
        });
      } catch (err) {
        console.warn(`[LEVEL ROLE WARN] Could not create "${tier.name}":`, err.message);
        continue;
      }
    }
    if (role.position >= botMember.roles.highest.position) continue;
    if (!member.roles.cache.has(role.id)) {
      try {
        await member.roles.add(role);
        unlocked.push(role.name);
      } catch (err) {
        console.warn(`[LEVEL ROLE WARN] Could not assign "${role.name}":`, err.message);
      }
    }
  }
  return unlocked;
}

async function awardXP(guild, member, amount, { isMessage = false, voiceMinutes = 0, cooldownMs = 0 } = {}) {
  if (!guild || !member || member.user?.bot) return null;

  const now = Date.now();
  const current = await getUserXP(guild.id, member.id);

  if (cooldownMs > 0 && now - Number(current.last_xp_at || 0) < cooldownMs) {
    return null;
  }

  // Apply 2x XP Boost Chip if active
  let effectiveAmount = amount;
  if (db.isDBReady() && amount > 0) {
    try {
      const cw = await db.query(
        'SELECT xp_boost_until FROM user_cyberware WHERE guild_id = $1 AND user_id = $2',
        [guild.id, member.id]
      );
      if (Number(cw.rows[0]?.xp_boost_until || 0) > now) {
        effectiveAmount = amount * 2;
      }
    } catch {}
  }

  const newXP = Number(current.xp || 0) + effectiveAmount;
  const oldLevel = Number(current.level || 0);
  const newLevel = levelFromXP(newXP);
  const newMessages = Number(current.messages || 0) + (isMessage ? 1 : 0);
  const newVoiceMinutes = Number(current.voice_minutes || 0) + voiceMinutes;

  const record = {
    guild_id: guild.id,
    user_id: member.id,
    xp: newXP,
    level: newLevel,
    messages: newMessages,
    voice_minutes: newVoiceMinutes,
    last_xp_at: isMessage ? now : Number(current.last_xp_at || 0)
  };

  if (db.isDBReady()) {
    await db.query(
      `INSERT INTO user_xp (guild_id, user_id, xp, level, messages, voice_minutes, last_xp_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (guild_id, user_id)
       DO UPDATE SET
         xp = EXCLUDED.xp,
         level = EXCLUDED.level,
         messages = EXCLUDED.messages,
         voice_minutes = EXCLUDED.voice_minutes,
         last_xp_at = EXCLUDED.last_xp_at`,
      [guild.id, member.id, newXP, newLevel, newMessages, newVoiceMinutes, record.last_xp_at]
    );
  } else {
    memoryXP.set(`${guild.id}:${member.id}`, record);
  }

  let unlockedRoles = [];
  if (newLevel > oldLevel) {
    unlockedRoles = await syncLevelRoles(member, newLevel);
  }

  return {
    record,
    leveledUp: newLevel > oldLevel,
    oldLevel,
    newLevel,
    unlockedRoles
  };
}

module.exports = {
  levelFromXP,
  xpForLevel,
  progressBar,
  getUserXP,
  awardXP,
  syncLevelRoles
};
