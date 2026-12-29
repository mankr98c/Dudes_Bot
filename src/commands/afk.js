const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const db = require('../db');

const afkCache = new Map();

async function setAfk(guildId, userId, reason) {
  const entry = { guildId, userId, reason: reason || 'AFK', since: Date.now() };
  afkCache.set(`${guildId}:${userId}`, entry);
  if (db.isDBReady()) {
    await db.query(
      `INSERT INTO afk_users (guild_id, user_id, reason, since)
       VALUES ($1,$2,$3,$4)
       ON CONFLICT (guild_id, user_id)
       DO UPDATE SET reason = EXCLUDED.reason, since = EXCLUDED.since`,
      [guildId, userId, entry.reason, entry.since]
    ).catch(() => {});
  }
  return entry;
}

async function getAfk(guildId, userId) {
  const key = `${guildId}:${userId}`;
  if (afkCache.has(key)) return afkCache.get(key);
  if (db.isDBReady()) {
    const res = await db.query('SELECT * FROM afk_users WHERE guild_id = $1 AND user_id = $2', [guildId, userId]).catch(() => null);
    if (res?.rows?.[0]) {
      const r = res.rows[0];
      const entry = { guildId: r.guild_id, userId: r.user_id, reason: r.reason, since: Number(r.since) };
      afkCache.set(key, entry);
      return entry;
    }
  }
  return null;
}

async function clearAfk(guildId, userId) {
  const key = `${guildId}:${userId}`;
  const existing = await getAfk(guildId, userId);
  afkCache.delete(key);
  if (db.isDBReady() && existing) {
    await db.query('DELETE FROM afk_users WHERE guild_id = $1 AND user_id = $2', [guildId, userId]).catch(() => {});
  }
  return existing;
}

module.exports = {
  setAfk,
  getAfk,
  clearAfk,
  data: new SlashCommandBuilder()
    .setName('afk')
    .setDescription('Set your AFK status so pings auto-reply while you’re away')
    .addStringOption(o => o.setName('reason').setDescription('Why are you AFK? (e.g. grabbing food)').setMaxLength(150).setRequired(false)),

  async execute(interaction) {
    const reason = interaction.options.getString('reason') || 'AFK';
    await setAfk(interaction.guildId, interaction.user.id, reason);
    return interaction.reply({
      content: `💤 You are now **AFK**: *${reason}*. Sending a message will automatically remove your AFK status.`,
      flags: MessageFlags.Ephemeral
    });
  }
};
