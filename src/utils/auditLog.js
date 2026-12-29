const { EmbedBuilder } = require('discord.js');
const { resolveChannel } = require('./settings');

async function sendAuditLog(guild, embed) {
  if (!guild) return;
  try {
    const logChannel = await resolveChannel(guild, 'mod_log_channel_id', ['mod-log', 'mod-logs', 'audit-log']);
    if (!logChannel || !logChannel.isTextBased()) return;
    await logChannel.send({ embeds: [embed] });
  } catch (err) {
    console.warn('[AUDIT LOG WARN]', err.message);
  }
}

function buildAuditEmbed({ title, color = 0x5865F2, description = '', fields = [], user = null }) {
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setTimestamp();
  if (description) embed.setDescription(description);
  if (fields.length > 0) embed.addFields(fields);
  if (user) {
    embed.setThumbnail(user.displayAvatarURL({ size: 128 }));
    embed.setFooter({ text: `User ID: ${user.id}` });
  }
  return embed;
}

module.exports = {
  sendAuditLog,
  buildAuditEmbed
};
