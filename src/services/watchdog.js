const { EmbedBuilder } = require('discord.js');
const db = require('../db');
const { getSettings, resolveChannel } = require('../utils/settings');

const ALERT_COOLDOWN_MS = 2 * 60 * 60 * 1000;
const lastAlertAt = new Map(); // `${guildId}:${key}` -> timestamp

async function sendAlert(guild, key, title, description) {
  const mapKey = `${guild.id}:${key}`;
  const last = lastAlertAt.get(mapKey) || 0;
  if (Date.now() - last < ALERT_COOLDOWN_MS) return false;

  const logCh = await resolveChannel(guild, 'mod_log_channel_id', ['mod-logs', 'mod-log']);
  if (!logCh || !logCh.isTextBased()) return false;

  lastAlertAt.set(mapKey, Date.now());
  await logCh.send({
    embeds: [
      new EmbedBuilder()
        .setColor(0xFF2A6D)
        .setTitle(`🚨 Watchdog Alert: ${title}`)
        .setDescription(description)
        .setFooter({ text: 'Silent Health Watchdog • 2h alert cooldown' })
        .setTimestamp()
    ]
  }).catch(() => {});
  return true;
}

async function runHealthWatchdog(client) {
  // 1. Verify PostgreSQL responsiveness
  let dbOk = false;
  if (db.isDBReady()) {
    try {
      await db.query('SELECT 1');
      dbOk = true;
    } catch (err) {
      for (const guild of client.guilds.cache.values()) {
        await sendAlert(guild, 'db_down', 'PostgreSQL Query Failed', `\`${err.message}\``);
      }
      return { dbOk: false };
    }
  } else {
    for (const guild of client.guilds.cache.values()) {
      await sendAlert(guild, 'db_disconnected', 'PostgreSQL Disconnected', 'Bot is running in memory-only fallback mode.');
    }
    return { dbOk: false };
  }

  // 2. Per-guild checks: missing counters, missing mod-logs, stale feeds check
  const now = Date.now();
  for (const guild of client.guilds.cache.values()) {
    try {
      const s = await getSettings(guild.id);
      if (s.member_counter_channel_id) {
        const ch = guild.channels.cache.get(s.member_counter_channel_id);
        if (!ch) {
          await sendAlert(guild, 'counter_missing', 'Member Counter VC Missing', `Configured counter channel \`${s.member_counter_channel_id}\` was deleted or is inaccessible.`);
        } else if (now - Number(s.member_counter_updated_at || 0) > 60 * 60 * 1000) {
          await sendAlert(guild, 'counter_stale', 'Member Counter Stale', `Counter <#${ch.id}> hasn't refreshed in over 60 minutes.`);
        }
      }
      if (s.counting_channel_id && !guild.channels.cache.get(s.counting_channel_id)) {
        await sendAlert(guild, 'counting_missing', '#counting Channel Missing', `Configured \`${s.counting_channel_id}\` is missing.`);
      }
    } catch {}
  }

  return { dbOk };
}

module.exports = { runHealthWatchdog };
