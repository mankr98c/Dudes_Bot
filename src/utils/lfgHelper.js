const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const db = require('../db');

const activeLFGs = new Map();

function buildLFGEmbed(session) {
  const remaining = Math.max(0, session.totalCapacity - session.members.length);
  const isFull = remaining === 0;
  const memberListText = session.members
    .map((id, idx) => `${idx + 1}. <@${id}>${id === session.hostId ? ' (Host)' : ''}`)
    .join('\n') || 'None';

  const expiresUnix = Math.floor(session.expiresAt / 1000);
  const color = session.status === 'cancelled'
    ? 0x7F8C8D
    : session.status === 'expired'
      ? 0x64748B
      : isFull
        ? 0x5865F2
        : 0x00D26A;

  const titlePrefix = session.status === 'cancelled'
    ? '❌ [CANCELLED] '
    : session.status === 'expired'
      ? '⌛ [EXPIRED] '
      : isFull
        ? '✅ [FULL] '
        : '';

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(`${titlePrefix}${session.icon} LFG: ${session.game}`)
    .setDescription(
      session.status === 'cancelled'
        ? `This LFG request was cancelled.`
        : session.status === 'expired'
          ? `This LFG request expired.`
          : `<@${session.hostId}> is looking for teammates! Expires <t:${expiresUnix}:R>.`
    )
    .addFields(
      { name: '👑 Party Host', value: `<@${session.hostId}>`, inline: true },
      { name: '🎯 Needed Slots', value: isFull ? '✅ **FULL**' : `**${remaining}** player(s)`, inline: true },
      { name: '🕹️ Activity / Rank', value: session.activity || 'Casual / Any', inline: true },
      { name: `👥 Current Squad (${session.members.length}/${session.totalCapacity})`, value: memberListText },
      { name: '📝 Notes', value: session.note || 'Join in!' }
    )
    .setFooter({ text: session.status === 'open' || session.status === 'full' ? 'Click [Join Squad] below to hop in!' : 'LFG closed' })
    .setTimestamp();

  if (session.voiceChannelId) {
    embed.addFields({ name: '🔊 Voice Channel', value: `<#${session.voiceChannelId}>`, inline: true });
  }

  return embed;
}

function buildLFGComponents(session) {
  if (session.status === 'cancelled' || session.status === 'expired') {
    return [];
  }
  const isFull = session.members.length >= session.totalCapacity;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('lfg_join')
      .setLabel(isFull ? 'Squad Full' : 'Join Squad')
      .setEmoji(isFull ? '🔒' : '🟢')
      .setStyle(isFull ? ButtonStyle.Secondary : ButtonStyle.Success)
      .setDisabled(isFull),
    new ButtonBuilder()
      .setCustomId('lfg_leave')
      .setLabel('Leave Squad')
      .setEmoji('🟡')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('lfg_cancel')
      .setLabel('Cancel')
      .setEmoji('🔴')
      .setStyle(ButtonStyle.Danger)
  );
  if (session.voiceChannelId && session.guildId) {
    row.addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel('Join VC')
        .setEmoji('🔊')
        .setURL(`https://discord.com/channels/${session.guildId}/${session.voiceChannelId}`)
    );
  }
  return [row];
}

async function saveLFG(session) {
  activeLFGs.set(session.messageId, session);
  if (db.isDBReady()) {
    try {
      await db.query(
        `INSERT INTO lfg_sessions
          (message_id, channel_id, guild_id, host_id, game, icon, total_capacity, members, activity, note, voice_channel_id, status, expires_at, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (message_id)
         DO UPDATE SET
           members = EXCLUDED.members,
           voice_channel_id = EXCLUDED.voice_channel_id,
           status = EXCLUDED.status,
           expires_at = EXCLUDED.expires_at`,
        [
          session.messageId,
          session.channelId,
          session.guildId,
          session.hostId,
          session.game,
          session.icon,
          session.totalCapacity,
          JSON.stringify(session.members),
          session.activity,
          session.note,
          session.voiceChannelId || null,
          session.status,
          session.expiresAt,
          session.createdAt || Date.now()
        ]
      );
    } catch (err) {
      console.error('[LFG DB ERROR] saveLFG:', err.message);
    }
  }
}

async function getLFG(messageId) {
  if (activeLFGs.has(messageId)) return activeLFGs.get(messageId);
  if (db.isDBReady()) {
    try {
      const res = await db.query('SELECT * FROM lfg_sessions WHERE message_id = $1', [messageId]);
      const row = res.rows[0];
      if (row) {
        const session = {
          messageId: row.message_id,
          channelId: row.channel_id,
          guildId: row.guild_id,
          hostId: row.host_id,
          game: row.game,
          icon: row.icon,
          totalCapacity: Number(row.total_capacity),
          members: Array.isArray(row.members) ? row.members : JSON.parse(row.members || '[]'),
          activity: row.activity,
          note: row.note,
          voiceChannelId: row.voice_channel_id,
          status: row.status,
          expiresAt: Number(row.expires_at),
          createdAt: Number(row.created_at)
        };
        activeLFGs.set(messageId, session);
        return session;
      }
    } catch (err) {
      console.error('[LFG DB ERROR] getLFG:', err.message);
    }
  }
  return null;
}

async function deleteLFGFromCache(messageId) {
  activeLFGs.delete(messageId);
}

module.exports = {
  activeLFGs,
  buildLFGEmbed,
  buildLFGComponents,
  saveLFG,
  getLFG,
  deleteLFGFromCache
};
