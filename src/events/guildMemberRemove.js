const { Events } = require('discord.js');
const { sendAuditLog, buildAuditEmbed } = require('../utils/auditLog');

module.exports = {
  name: Events.GuildMemberRemove,
  async execute(member) {
    const { guild, user } = member;
    if (!guild || !user) return;

    await sendAuditLog(
      guild,
      buildAuditEmbed({
        title: '📤 Member Left',
        color: 0xEF4444,
        description: `**${user.tag}** (<@${user.id}>) left the server.`,
        fields: [
          { name: 'Member Count', value: `${guild.memberCount}`, inline: true }
        ],
        user
      })
    );
  }
};
