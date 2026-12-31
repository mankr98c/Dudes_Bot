const { SlashCommandBuilder } = require('discord.js');
const config = require('../config');
const { findRole } = require('../utils/roleHelper');
const {
  activeLFGs,
  buildLFGEmbed,
  buildLFGComponents,
  saveLFG
} = require('../utils/lfgHelper');

const GAME_ROLE_KEYS = {
  'Apex Legends': 'role_apex',
  'Valorant': 'role_valorant',
  'Genshin Impact': 'role_genshin',
  'BGMI': 'role_mobile',
  'Fortnite': 'role_fortnite'
};

const GAME_ICONS = {
  'Apex Legends': '🪂',
  'Valorant': '🎯',
  'Genshin Impact': '✨',
  'BGMI': '📱',
  'Fortnite': '🏆',
  'Other': '🎮'
};

module.exports = {
  activeLFGs,
  data: new SlashCommandBuilder()
    .setName('lfg')
    .setDescription('Find teammates for your game with role auto-ping & VC link')
    .addStringOption(option =>
      option
        .setName('game')
        .setDescription('Select the game you are playing')
        .setRequired(true)
        .addChoices(
          { name: '🪂 Apex Legends', value: 'Apex Legends' },
          { name: '🎯 Valorant', value: 'Valorant' },
          { name: '✨ Genshin Impact', value: 'Genshin Impact' },
          { name: '📱 BGMI', value: 'BGMI' },
          { name: '🏆 Fortnite', value: 'Fortnite' },
          { name: '🎮 Other Game', value: 'Other' }
        )
    )
    .addIntegerOption(option =>
      option
        .setName('slots')
        .setDescription('Number of additional players needed (1 - 5)')
        .setRequired(true)
        .setMinValue(1)
        .setMaxValue(5)
    )
    .addStringOption(option =>
      option
        .setName('activity')
        .setDescription('Mode or Rank (e.g. Ranked Plat+, Unrated chill, Weekly Bosses)')
        .setRequired(false)
    )
    .addStringOption(option =>
      option
        .setName('note')
        .setDescription('Additional notes (e.g. mic required, drop your IGN)')
        .setRequired(false)
    )
    .addIntegerOption(option =>
      option
        .setName('expires_minutes')
        .setDescription('Auto-expire after X minutes (default 60, max 240)')
        .setRequired(false)
        .setMinValue(5)
        .setMaxValue(240)
    )
    .addBooleanOption(option =>
      option
        .setName('ping')
        .setDescription('Ping the matching game role automatically? (default: true)')
        .setRequired(false)
    ),

  async execute(interaction) {
    const game = interaction.options.getString('game');
    const slots = interaction.options.getInteger('slots');
    const activity = interaction.options.getString('activity') || 'Casual / Any';
    const note = interaction.options.getString('note') || 'Join in!';
    const expiresMinutes = interaction.options.getInteger('expires_minutes') || 60;
    const shouldPing = interaction.options.getBoolean('ping') ?? true;

    const icon = GAME_ICONS[game] || '🎮';
    const voiceChannelId = interaction.member?.voice?.channelId || null;

    let pingContent = '';
    let allowedRoles = [];
    if (shouldPing && GAME_ROLE_KEYS[game]) {
      const roleConf = config.roles[GAME_ROLE_KEYS[game]];
      if (roleConf) {
        const role = await findRole(interaction.guild, roleConf, { refresh: false });
        if (role) {
          pingContent = `${role} — <@${interaction.user.id}> is looking for **${slots}** more for **${game}**!`;
          allowedRoles = [role.id];
        }
      }
    }

    const now = Date.now();
    const session = {
      messageId: null,
      channelId: interaction.channelId,
      guildId: interaction.guildId,
      hostId: interaction.user.id,
      game,
      icon,
      totalCapacity: slots + 1,
      members: [interaction.user.id],
      activity,
      note,
      voiceChannelId,
      status: 'open',
      expiresAt: now + expiresMinutes * 60 * 1000,
      createdAt: now
    };

    await interaction.reply({
      content: pingContent || undefined,
      embeds: [buildLFGEmbed(session)],
      components: buildLFGComponents(session),
      allowedMentions: { roles: allowedRoles, users: [interaction.user.id] }
    });
    const replyMsg = await interaction.fetchReply();

    session.messageId = replyMsg.id;
    await saveLFG(session);
  }
};
