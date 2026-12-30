const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const config = require('../config');
const { fetchRolesOnce, getOrCreateRole } = require('../utils/roleHelper');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup-roles')
    .setDescription('Deploy the interactive role picker embed with buttons')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles),

  async execute(interaction) {
    const { guild, channel } = interaction;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // Fetch guild roles once instead of looping API fetches
    await fetchRolesOnce(guild);

    // Pre-create or verify all required roles exist with proper colors
    const newlyCreated = [];
    for (const [key, roleConf] of Object.entries(config.roles)) {
      try {
        const { role, created } = await getOrCreateRole(guild, key, roleConf, { refresh: false });
        if (role && created) {
          newlyCreated.push(role.name);
        }
      } catch (err) {
        console.error(`[SETUP-ROLES WARN] Failed to verify role ${roleConf.name}:`, err);
      }
    }

    const embed = new EmbedBuilder()
      .setColor(0x5865F2)
      .setTitle('🎭 THE DUDES — Choose Your Game & Community Roles')
      .setDescription(
        'Welcome to **THE DUDES** gaming hub!\n\n' +
        'Click the buttons below to **add or remove** roles. Picking a role **unlocks that game/topic\'s text & voice channels** and lets you receive squad pings.\n\n' +
        '🎮 **Games & Platforms:**\n' +
        '• 🎯 **Valorant** — 5-Stacks, Premier comms & updates\n' +
        '• 🪂 **Apex** — Trios, Duos, Ranked grinding & updates\n' +
        '• ✨ **Genshin** — Co-op domains, boss carries & wish flex\n' +
        '• 🏆 **Fortnite** — Battle Royale, Zero Build & squads\n' +
        '• 📱 **Mobile Games** — BGMI, COD Mobile & mobile squads\n' +
        '• 🎮 **PC & Console** — PC, PlayStation, Xbox & Switch\n\n' +
        '🍿 **Community & Pings:**\n' +
        '• ⛩️ **Anime Lounge** — Episode talks & watch parties\n' +
        '• 🍿 **Movies** — Weekend movie streams & watchparties\n' +
        '• 🔔 **Server Pings** — Major updates & events\n\n' +
        '_Tip: Click a button again anytime to remove the role._'
      )
      .setFooter({ text: 'THE DUDES • Official Self-Role System' })
      .setTimestamp();

    // Row 1: 5 Game Roles
    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('role_valorant')
        .setLabel(config.roles.role_valorant.label)
        .setEmoji(config.roles.role_valorant.emoji)
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('role_apex')
        .setLabel(config.roles.role_apex.label)
        .setEmoji(config.roles.role_apex.emoji)
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId('role_genshin')
        .setLabel(config.roles.role_genshin.label)
        .setEmoji(config.roles.role_genshin.emoji)
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId('role_fortnite')
        .setLabel(config.roles.role_fortnite.label)
        .setEmoji(config.roles.role_fortnite.emoji)
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('role_mobile')
        .setLabel(config.roles.role_mobile.label)
        .setEmoji(config.roles.role_mobile.emoji)
        .setStyle(ButtonStyle.Secondary)
    );

    // Row 2: 4 Platform, Community & Ping Roles
    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('role_pc_console')
        .setLabel(config.roles.role_pc_console.label)
        .setEmoji(config.roles.role_pc_console.emoji)
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId('role_anime')
        .setLabel(config.roles.role_anime.label)
        .setEmoji(config.roles.role_anime.emoji)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('role_movies')
        .setLabel(config.roles.role_movies.label)
        .setEmoji(config.roles.role_movies.emoji)
        .setStyle(ButtonStyle.Secondary),
      new ButtonBuilder()
        .setCustomId('role_notifications')
        .setLabel(config.roles.role_notifications.label)
        .setEmoji(config.roles.role_notifications.emoji)
        .setStyle(ButtonStyle.Secondary)
    );

    await channel.send({
      embeds: [embed],
      components: [row1, row2]
    });

    let confirmationText = '✅ Role selection embed has been posted!';
    if (newlyCreated.length > 0) {
      confirmationText += `\n✨ Auto-created **${newlyCreated.length}** missing role(s) with custom colors: \`${newlyCreated.join(', ')}\`!`;
    }

    await interaction.editReply({
      content: confirmationText
    });
  }
};
