const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');
const { sendAuditLog, buildAuditEmbed } = require('../utils/auditLog');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('unlock')
    .setDescription('Unlock a text channel so @everyone can send messages again')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption(o => o.setName('channel').setDescription('Channel to unlock (defaults to current)').addChannelTypes(ChannelType.GuildText).setRequired(false)),

  async execute(interaction) {
    const ch = interaction.options.getChannel('channel') || interaction.channel;
    await ch.permissionOverwrites.edit(interaction.guild.roles.everyone, {
      SendMessages: null,
      CreatePublicThreads: null,
      SendMessagesInThreads: null
    }, { reason: `Unlocked by ${interaction.user.tag}` });

    await sendAuditLog(interaction.guild, buildAuditEmbed({
      title: '🔓 Channel Unlocked',
      color: 0x22C55E,
      description: `<#${ch.id}> unlocked by <@${interaction.user.id}>.`,
      user: interaction.user
    }));

    return interaction.reply({ content: `🔓 Unlocked ${ch}.` });
  }
};
