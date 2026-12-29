const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags
} = require('discord.js');
const { sendAuditLog, buildAuditEmbed } = require('../utils/auditLog');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('mod')
    .setDescription('Moderation tools (timeout, kick, ban, clear messages)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addSubcommand(sub =>
      sub
        .setName('timeout')
        .setDescription('Temporarily mute a member')
        .addUserOption(o => o.setName('user').setDescription('Member to timeout').setRequired(true))
        .addIntegerOption(o => o.setName('minutes').setDescription('Duration in minutes (1–40320)').setRequired(true).setMinValue(1).setMaxValue(40320))
        .addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(false))
    )
    .addSubcommand(sub =>
      sub
        .setName('kick')
        .setDescription('Kick a member from the server')
        .addUserOption(o => o.setName('user').setDescription('Member to kick').setRequired(true))
        .addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(false))
    )
    .addSubcommand(sub =>
      sub
        .setName('ban')
        .setDescription('Ban a member from the server')
        .addUserOption(o => o.setName('user').setDescription('Member to ban').setRequired(true))
        .addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(false))
    )
    .addSubcommand(sub =>
      sub
        .setName('clear')
        .setDescription('Bulk delete recent messages in this channel (1–100)')
        .addIntegerOption(o => o.setName('amount').setDescription('Number of messages to delete').setRequired(true).setMinValue(1).setMaxValue(100))
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const { guild, member: actor } = interaction;

    if (sub === 'clear') {
      if (!actor.permissions.has(PermissionFlagsBits.ManageMessages)) {
        return interaction.reply({ content: '❌ You need **Manage Messages** permission.', flags: MessageFlags.Ephemeral });
      }
      const amount = interaction.options.getInteger('amount');
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const deleted = await interaction.channel.bulkDelete(amount, true);
      await sendAuditLog(
        guild,
        buildAuditEmbed({
          title: '🧹 Messages Purged',
          color: 0xF59E0B,
          description: `<@${actor.id}> deleted **${deleted.size}** message(s) in <#${interaction.channelId}>.`,
          user: interaction.user
        })
      );
      return interaction.editReply({ content: `🧹 Deleted **${deleted.size}** message(s).` });
    }

    const targetUser = interaction.options.getUser('user');
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const targetMember = await guild.members.fetch(targetUser.id).catch(() => null);

    if (sub === 'timeout') {
      if (!targetMember) return interaction.reply({ content: '⚠️ Member not found.', flags: MessageFlags.Ephemeral });
      if (!targetMember.moderatable) return interaction.reply({ content: '⚠️ I cannot timeout that member (role hierarchy).', flags: MessageFlags.Ephemeral });
      const minutes = interaction.options.getInteger('minutes');
      await targetMember.timeout(minutes * 60 * 1000, `${reason} (by ${interaction.user.tag})`);
      await sendAuditLog(
        guild,
        buildAuditEmbed({
          title: '⏳ Member Timed Out',
          color: 0xF59E0B,
          description: `<@${targetUser.id}> timed out for **${minutes} min** by <@${actor.id}>.`,
          fields: [{ name: 'Reason', value: reason }],
          user: targetUser
        })
      );
      return interaction.reply({ content: `⏳ Timed out <@${targetUser.id}> for **${minutes} minute(s)**. Reason: ${reason}` });
    }

    if (sub === 'kick') {
      if (!actor.permissions.has(PermissionFlagsBits.KickMembers)) {
        return interaction.reply({ content: '❌ You need **Kick Members** permission.', flags: MessageFlags.Ephemeral });
      }
      if (!targetMember || !targetMember.kickable) {
        return interaction.reply({ content: '⚠️ I cannot kick that member.', flags: MessageFlags.Ephemeral });
      }
      await targetMember.kick(`${reason} (by ${interaction.user.tag})`);
      await sendAuditLog(
        guild,
        buildAuditEmbed({
          title: '👢 Member Kicked',
          color: 0xEF4444,
          description: `**${targetUser.tag}** kicked by <@${actor.id}>.`,
          fields: [{ name: 'Reason', value: reason }],
          user: targetUser
        })
      );
      return interaction.reply({ content: `👢 Kicked **${targetUser.tag}**. Reason: ${reason}` });
    }

    if (sub === 'ban') {
      if (!actor.permissions.has(PermissionFlagsBits.BanMembers)) {
        return interaction.reply({ content: '❌ You need **Ban Members** permission.', flags: MessageFlags.Ephemeral });
      }
      if (targetMember && !targetMember.bannable) {
        return interaction.reply({ content: '⚠️ I cannot ban that member.', flags: MessageFlags.Ephemeral });
      }
      await guild.members.ban(targetUser.id, { reason: `${reason} (by ${interaction.user.tag})` });
      await sendAuditLog(
        guild,
        buildAuditEmbed({
          title: '🔨 Member Banned',
          color: 0xDC2626,
          description: `**${targetUser.tag}** banned by <@${actor.id}>.`,
          fields: [{ name: 'Reason', value: reason }],
          user: targetUser
        })
      );
      return interaction.reply({ content: `🔨 Banned **${targetUser.tag}**. Reason: ${reason}` });
    }
  }
};
