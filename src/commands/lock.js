const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { sendAuditLog, buildAuditEmbed } = require('../utils/auditLog');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('lock')
    .setDescription('Lock a text channel so @everyone cannot send messages')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption(o => o.setName('channel').setDescription('Channel to lock (defaults to current)').addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addStringOption(o => o.setName('reason').setDescription('Reason').setRequired(false)),

  async execute(interaction) {
    const ch = interaction.options.getChannel('channel') || interaction.channel;
    const reason = interaction.options.getString('reason') || 'Channel locked by staff';
    await ch.permissionOverwrites.edit(interaction.guild.roles.everyone, {
      SendMessages: false,
      CreatePublicThreads: false,
      SendMessagesInThreads: false
    }, { reason: `${reason} (by ${interaction.user.tag})` });

    await sendAuditLog(interaction.guild, buildAuditEmbed({
      title: '🔒 Channel Locked',
      color: 0xEF4444,
      description: `<#${ch.id}> locked by <@${interaction.user.id}>.\nReason: ${reason}`,
      user: interaction.user
    }));

    return interaction.reply({ content: `🔒 Locked ${ch}. Reason: ${reason}` });
  }
};
