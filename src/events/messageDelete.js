const { Events } = require('discord.js');
const { sendAuditLog, buildAuditEmbed } = require('../utils/auditLog');

module.exports = {
  name: Events.MessageDelete,
  async execute(message) {
    if (!message.guild || message.author?.bot) return;

    const content = message.content ? message.content.slice(0, 1000) : '_[No text / uncached message]_';
    const attachments = message.attachments?.size
      ? `\nAttachments: ${message.attachments.map(a => a.name).join(', ')}`
      : '';

    await sendAuditLog(
      message.guild,
      buildAuditEmbed({
        title: '🗑️ Message Deleted',
        color: 0xEF4444,
        description: `Message by ${message.author ? `<@${message.author.id}>` : 'Unknown'} deleted in <#${message.channelId}>`,
        fields: [
          { name: 'Content', value: (content + attachments).slice(0, 1024) }
        ],
        user: message.author || null
      })
    );
  }
};
