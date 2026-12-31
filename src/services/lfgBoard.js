const { EmbedBuilder } = require('discord.js');
const db = require('../db');
const { getSettings, updateSetting, resolveChannel } = require('../utils/settings');

const lastBoardHashes = new Map();

async function updateLFGBoard(client) {
  if (!db.isDBReady()) return;

  for (const guild of client.guilds.cache.values()) {
    try {
      const lfgCh = await resolveChannel(guild, null, ['lfg']);
      if (!lfgCh || !lfgCh.isTextBased()) continue;

      const lfgRes = await db.query(
        `SELECT * FROM lfg_sessions WHERE guild_id = $1 AND status IN ('open', 'full') AND expires_at > $2 ORDER BY created_at DESC LIMIT 8`,
        [guild.id, Date.now()]
      );

      const activeVCs = [...guild.channels.cache.values()].filter(
        c =>
          c.isVoiceBased() &&
          c.id !== guild.afkChannelId &&
          !c.name.toLowerCase().includes('members:') &&
          c.members.filter(m => !m.user.bot).size > 0
      );

      const lfgLines = lfgRes.rows.map(row => {
        const members = Array.isArray(row.members) ? row.members : JSON.parse(row.members || '[]');
        const vcText = row.voice_channel_id ? ` • <#${row.voice_channel_id}>` : '';
        return `${row.icon || '🎮'} **${row.game}** — ${members.length}/${row.total_capacity} (\`${row.status.toUpperCase()}\`) by <@${row.host_id}>${vcText} • [Join](https://discord.com/channels/${guild.id}/${row.channel_id}/${row.message_id})`;
      });

      const vcLines = activeVCs.slice(0, 8).map(vc => {
        const count = vc.members.filter(m => !m.user.bot).size;
        const limit = vc.userLimit > 0 ? `/${vc.userLimit}` : '';
        return `🔊 <#${vc.id}> — **${count}${limit}** online`;
      });

      const hash = `${lfgLines.join('|')}||${vcLines.join('|')}`;
      const settings = await getSettings(guild.id);
      if (lastBoardHashes.get(guild.id) === hash && settings.lfg_board_message_id) continue;

      const embed = new EmbedBuilder()
        .setColor(0x22C55E)
        .setTitle('📡 Live Squad & Voice Board')
        .addFields(
          {
            name: `🪂 Open Squads (${lfgLines.length})`,
            value: lfgLines.length ? lfgLines.join('\n').slice(0, 1020) : '*No open LFGs right now — run `/lfg` to start one!*'
          },
          {
            name: `🔊 Active Voice Rooms (${vcLines.length})`,
            value: vcLines.length ? vcLines.join('\n').slice(0, 1020) : '*All VCs are quiet — hop into `Join To Create`!*'
          }
        )
        .setFooter({ text: 'Auto-updates every minute • Run /lfg to create a squad' })
        .setTimestamp();

      let msg = null;
      if (settings.lfg_board_message_id) {
        msg = await lfgCh.messages.fetch(settings.lfg_board_message_id).catch(() => null);
      }

      if (msg) {
        await msg.edit({ embeds: [embed] }).catch(() => {});
      } else {
        msg = await lfgCh.send({ embeds: [embed] }).catch(() => null);
        if (msg) {
          await updateSetting(guild.id, 'lfg_board_message_id', msg.id);
          await msg.pin().catch(() => {});
        }
      }
      lastBoardHashes.set(guild.id, hash);
    } catch (err) {
      console.warn(`[LFG BOARD WARN] ${guild.name}:`, err.message);
    }
  }
}

module.exports = { updateLFGBoard };
