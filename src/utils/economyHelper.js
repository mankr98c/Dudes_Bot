const db = require('../db');

const memoryEco = new Map();

async function getBalance(guildId, userId) {
  if (db.isDBReady()) {
    const res = await db.query(
      'SELECT * FROM economy WHERE guild_id = $1 AND user_id = $2',
      [guildId, userId]
    );
    if (res.rows[0]) return res.rows[0];
  } else {
    const key = `${guildId}:${userId}`;
    if (memoryEco.has(key)) return memoryEco.get(key);
  }
  return {
    guild_id: guildId,
    user_id: userId,
    coins: 100,
    daily_streak: 0,
    last_daily_at: 0,
    custom_role_id: null
  };
}

async function addCoins(guildId, userId, delta) {
  const cur = await getBalance(guildId, userId);
  const newCoins = Math.max(0, Number(cur.coins || 0) + delta);
  const updated = { ...cur, coins: newCoins };

  if (db.isDBReady()) {
    await db.query(
      `INSERT INTO economy (guild_id, user_id, coins, daily_streak, last_daily_at, custom_role_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (guild_id, user_id)
       DO UPDATE SET coins = EXCLUDED.coins`,
      [guildId, userId, newCoins, Number(cur.daily_streak || 0), Number(cur.last_daily_at || 0), cur.custom_role_id || null]
    );
  } else {
    memoryEco.set(`${guildId}:${userId}`, updated);
  }
  return newCoins;
}

async function setDaily(guildId, userId, coins, streak, timestamp) {
  if (db.isDBReady()) {
    await db.query(
      `INSERT INTO economy (guild_id, user_id, coins, daily_streak, last_daily_at)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (guild_id, user_id)
       DO UPDATE SET coins = EXCLUDED.coins, daily_streak = EXCLUDED.daily_streak, last_daily_at = EXCLUDED.last_daily_at`,
      [guildId, userId, coins, streak, timestamp]
    );
  } else {
    const cur = await getBalance(guildId, userId);
    memoryEco.set(`${guildId}:${userId}`, { ...cur, coins, daily_streak: streak, last_daily_at: timestamp });
  }
}

async function setCustomRole(guildId, userId, roleId) {
  if (db.isDBReady()) {
    await db.query(
      `UPDATE economy SET custom_role_id = $1 WHERE guild_id = $2 AND user_id = $3`,
      [roleId, guildId, userId]
    );
  }
}

module.exports = {
  getBalance,
  addCoins,
  setDaily,
  setCustomRole
};
