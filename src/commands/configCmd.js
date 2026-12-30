const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  MessageFlags
} = require('discord.js');
const { getSettings, updateSetting } = require('../utils/settings');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('Configure THE DUDES bot channels, AutoMod, roles & region')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(sub => sub.setName('view').setDescription('Show current server configuration'))
    .addSubcommand(sub =>
      sub
        .setName('set-channel')
        .setDescription('Set a channel for a bot feature')
        .addStringOption(o =>
          o
            .setName('feature')
            .setDescription('Which feature channel to configure')
            .setRequired(true)
            .addChoices(
              { name: '👋 Welcome Channel', value: 'welcome_channel_id' },
              { name: '📋 Mod / Audit Logs', value: 'mod_log_channel_id' },
              { name: '🎬 Clips Channel', value: 'clips_channel_id' },
              { name: '💡 Suggestions Channel', value: 'suggestions_channel_id' },
              { name: '⭐ Level-Up Announcements', value: 'level_up_channel_id' },
              { name: '🌙 Daily Check-In Channel', value: 'daily_checkin_channel_id' },
              { name: '📰 Game News Channel', value: 'news_channel_id' },
              { name: '⛩️ Anime Channel', value: 'anime_channel_id' },
              { name: '⭐ Starboard / Hall of Fame', value: 'starboard_channel_id' }
            )
        )
        .addChannelOption(o =>
          o.setName('channel').setDescription('Target text channel').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName('set-auto-role')
        .setDescription('Automatically assign a role to every new member')
        .addRoleOption(o => o.setName('role').setDescription('Role to assign on join').setRequired(true))
    )
    .addSubcommand(sub =>
      sub
        .setName('set-automod')
        .setDescription('Enable or disable AutoMod (scam/invite/mass-mention protection)')
        .addBooleanOption(o => o.setName('enabled').setDescription('Enable AutoMod?').setRequired(true))
    )
    .addSubcommand(sub =>
      sub
        .setName('set-level-roles')
        .setDescription('Enable or disable automatic XP level tier roles')
        .addBooleanOption(o => o.setName('enabled').setDescription('Auto-create/assign Level 5–50 roles?').setRequired(true))
    )
    .addSubcommand(sub =>
      sub
        .setName('set-genshin-region')
        .setDescription('Set default server region for /genshin timers')
        .addStringOption(o =>
          o.setName('region').setDescription('Server region').setRequired(true)
            .addChoices(
              { name: 'Asia (UTC+8)', value: 'asia' },
              { name: 'Europe (UTC+1)', value: 'eu' },
              { name: 'America (UTC-5)', value: 'na' }
            )
        )
    )
    .addSubcommand(sub =>
      sub
        .setName('set-starboard-threshold')
        .setDescription('Set how many ⭐ reactions put a message in Hall of Fame')
        .addIntegerOption(o => o.setName('stars').setDescription('Minimum ⭐ count (2–20)').setRequired(true).setMinValue(2).setMaxValue(20))
    )
    .addSubcommand(sub =>
      sub.setName('create-counter').setDescription('Create a locked voice channel that displays live member count')
    )
    .addSubcommand(sub =>
      sub
        .setName('set-counter')
        .setDescription('Use an existing voice channel as the live member counter')
        .addChannelOption(o =>
          o
            .setName('channel')
            .setDescription('Voice channel to rename as 👥 Members: N every 10 min')
            .addChannelTypes(ChannelType.GuildVoice)
            .setRequired(true)
        )
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const { guild } = interaction;

    if (sub === 'view') {
      const s = await getSettings(guild.id);
      const fmtCh = (id) => id ? `<#${id}>` : '_Auto-detect / unset_';
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`⚙️ Configuration for ${guild.name}`)
        .addFields(
          { name: '👋 Welcome', value: fmtCh(s.welcome_channel_id), inline: true },
          { name: '📋 Mod Logs', value: fmtCh(s.mod_log_channel_id), inline: true },
          { name: '🎬 Clips', value: fmtCh(s.clips_channel_id), inline: true },
          { name: '💡 Suggestions', value: fmtCh(s.suggestions_channel_id), inline: true },
          { name: '⭐ Level-Up Channel', value: fmtCh(s.level_up_channel_id), inline: true },
          { name: '🌙 Daily Check-In', value: fmtCh(s.daily_checkin_channel_id), inline: true },
          { name: '📰 News', value: fmtCh(s.news_channel_id), inline: true },
          { name: '⛩️ Anime', value: fmtCh(s.anime_channel_id), inline: true },
          { name: '👥 Member Counter', value: fmtCh(s.member_counter_channel_id), inline: true },
          { name: '🎭 Auto-Role', value: s.auto_role_id ? `<@&${s.auto_role_id}>` : '_Disabled_', inline: true },
          { name: '🛡️ AutoMod', value: s.automod_enabled ? '✅ Enabled' : '❌ Disabled', inline: true },
          { name: '🏅 Level Roles', value: s.level_roles_enabled ? '✅ Enabled' : '❌ Disabled', inline: true },
          { name: '✨ Genshin Region', value: (s.genshin_region || 'asia').toUpperCase(), inline: true },
          { name: '⭐ Starboard', value: `${fmtCh(s.starboard_channel_id)} (${s.starboard_threshold || 3}⭐)`, inline: true }
        )
        .setTimestamp();
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    if (sub === 'set-channel') {
      const feature = interaction.options.getString('feature');
      const channel = interaction.options.getChannel('channel');
      await updateSetting(guild.id, feature, channel.id);
      return interaction.reply({ content: `✅ Set **${feature}** to ${channel}.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'set-auto-role') {
      const role = interaction.options.getRole('role');
      await updateSetting(guild.id, 'auto_role_id', role.id);
      return interaction.reply({ content: `✅ New members will automatically receive ${role}.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'set-automod') {
      const enabled = interaction.options.getBoolean('enabled');
      await updateSetting(guild.id, 'automod_enabled', enabled);
      return interaction.reply({ content: `✅ AutoMod is now **${enabled ? 'Enabled' : 'Disabled'}**.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'set-level-roles') {
      const enabled = interaction.options.getBoolean('enabled');
      await updateSetting(guild.id, 'level_roles_enabled', enabled);
      return interaction.reply({ content: `✅ Automatic level tier roles are now **${enabled ? 'Enabled' : 'Disabled'}**.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'set-genshin-region') {
      const region = interaction.options.getString('region');
      await updateSetting(guild.id, 'genshin_region', region);
      return interaction.reply({ content: `✅ Default Genshin region set to **${region.toUpperCase()}**.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'set-starboard-threshold') {
      const stars = interaction.options.getInteger('stars');
      await updateSetting(guild.id, 'starboard_threshold', stars);
      return interaction.reply({ content: `✅ Starboard threshold set to **${stars} ⭐**.`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'create-counter') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const ch = await guild.channels.create({
        name: `👥 Members: ${guild.memberCount}`,
        type: ChannelType.GuildVoice,
        permissionOverwrites: [{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.Connect] }],
        reason: 'Member counter created by /config create-counter'
      });
      await updateSetting(guild.id, 'member_counter_channel_id', ch.id);
      await updateSetting(guild.id, 'member_counter_updated_at', Date.now());
      return interaction.editReply({ content: `✅ Created member counter channel ${ch}! It updates automatically every 10 minutes.` });
    }

    if (sub === 'set-counter') {
      const ch = interaction.options.getChannel('channel');
      await updateSetting(guild.id, 'member_counter_channel_id', ch.id);
      await updateSetting(guild.id, 'member_counter_updated_at', 0);
      const desired = `👥 Members: ${guild.memberCount}`;
      if (ch.name !== desired) {
        await ch.setName(desired, 'Initial /config set-counter update').catch(() => {});
      }
      await updateSetting(guild.id, 'member_counter_updated_at', Date.now());
      return interaction.reply({
        content: `✅ Linked ${ch} as your live member counter (**${desired}**). Updates every 10 minutes!`,
        flags: MessageFlags.Ephemeral
      });
    }
  }
};
