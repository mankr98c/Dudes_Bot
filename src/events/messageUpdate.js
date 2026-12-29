const { Events } = require('discord.js');
const { sendAuditLog, buildAuditEmbed } = require('../utils/auditLog');

module.exports = {
  name: Events.MessageUpdate,
  async execute(oldMessage, newMessage) {
    if (!newMessage.guild || newMessage.author?.bot) return;
    if (oldMessage.content === newMessage.content) return;

    const before = oldMessage.content ? oldMessage.content.slice(0, 500) : '_[Uncached]_';
    const after = newMessage.content ? newMessage.content.slice(0, 500) : '_[Empty]_';

    await sendAuditLog(
      newMessage.guild,
      buildAuditEmbed({
        title: '✏️ Message Edited',
        color: 0xF59E0B,
        description: `Message by <@${newMessage.author.id}> edited in <#${newMessage.channelId}> — [Jump to message](${newMessage.url})`,
        fields: [
          { name: 'Before', value: before },
          { name: 'After', value: after }
        ],
        user: newMessage.author
      })
    );
  }
};
