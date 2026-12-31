const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  MessageFlags
} = require('discord.js');
const db = require('../db');
const { NEWS_SOURCES, resolveAnime, checkAllFeeds } = require('../services/feeds');
const { updateSetting } = require('../utils/settings');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('feeds')
    .setDescription('Manage live anime airing, YouTube upload & game news feeds')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand(sub =>
      sub
        .setName('add-anime')
        .setDescription('Track an anime via AniList and post new episode alerts')
        .addStringOption(o => o.setName('title').setDescription('Anime title (e.g. Solo Leveling)').setRequired(true))
        .addChannelOption(o => o.setName('channel').setDescription('Alert channel').addChannelTypes(ChannelType.GuildText).setRequired(false))
    )
    .addSubcommand(sub =>
      sub
        .setName('add-youtube')
        .setDescription('Track a YouTube channel (by UC... channel ID) for new uploads')
        .addStringOption(o => o.setName('channel_id').setDescription('YouTube Channel ID (starts with UC...)').setRequired(true))
        .addStringOption(o => o.setName('label').setDescription('Display name for alerts').setRequired(true))
        .addChannelOption(o => o.setName('channel').setDescription('Alert channel').addChannelTypes(ChannelType.GuildText).setRequired(false))
    )
    .addSubcommand(sub =>
      sub
        .setName('add-news')
        .setDescription('Track game news or Epic Games free games')
        .addStringOption(o =>
          o
            .setName('source')
            .setDescription('News source')
            .setRequired(true)
            .addChoices(
              { name: '🎁 Epic Games Free Games', value: 'epic_free' },
              { name: '🎯 Valorant News', value: 'valorant' },
              { name: '🪂 Apex Legends News', value: 'apex' },
              { name: '🏆 Fortnite News', value: 'fortnite' },
              { name: '✨ Genshin Impact News', value: 'genshin' }
            )
        )
        .addChannelOption(o => o.setName('channel').setDescription('Alert channel').addChannelTypes(ChannelType.GuildText).setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('list').setDescription('List all active tracked feeds on this server')
    )
    .addSubcommand(sub =>
      sub
        .setName('remove')
        .setDescription('Remove a tracked feed by its ID')
        .addIntegerOption(o => o.setName('id').setDescription('Feed ID from /feeds list').setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName('check-now').setDescription('Run an immediate check on all feeds for this server')
    )
    .addSubcommand(sub =>
      sub
        .setName('pings')
        .setDescription('Toggle auto-pinging game roles on Valorant/Apex/Genshin/Fortnite news')
        .addBooleanOption(o => o.setName('enabled').setDescription('Ping matching game role on news posts').setRequired(true))
    ),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({ content: '⚠️ Database is not connected right now.', flags: MessageFlags.Ephemeral });
    }

    const sub = interaction.options.getSubcommand();
    const targetChannel = interaction.options.getChannel('channel') || interaction.channel;

    if (sub === 'add-anime') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const title = interaction.options.getString('title');
      const media = await resolveAnime(title);
      if (!media) {
        return interaction.editReply({ content: `⚠️ Could not find **${title}** on AniList.` });
      }
      const label = media.title?.english || media.title?.romaji || title;
      const initialMarker = media.nextAiringEpisode ? `ep-${media.nextAiringEpisode.episode - 1}` : null;

      await db.query(
        `INSERT INTO tracked_feeds (guild_id, kind, target, label, channel_id, last_item_id, created_at)
         VALUES ($1, 'anime', $2, $3, $4, $5, $6)`,
        [interaction.guildId, String(media.id), label, targetChannel.id, initialMarker, Date.now()]
      );

      const nextLine = media.nextAiringEpisode
        ? `Next episode (#${media.nextAiringEpisode.episode}) airs <t:${media.nextAiringEpisode.airingAt}:R>.`
        : `Status: **${media.status}**`;

      return interaction.editReply({
        content: `⛩️ Now tracking **${label}** in ${targetChannel}!\n${nextLine}`
      });
    }

    if (sub === 'add-youtube') {
      const ytId = interaction.options.getString('channel_id').trim();
      const label = interaction.options.getString('label').trim();
      await db.query(
        `INSERT INTO tracked_feeds (guild_id, kind, target, label, channel_id, last_item_id, created_at)
         VALUES ($1, 'youtube', $2, $3, $4, NULL, $5)`,
        [interaction.guildId, ytId, label, targetChannel.id, Date.now()]
      );
      return interaction.reply({
        content: `🔴 Tracking YouTube channel **${label}** (\`${ytId}\`) in ${targetChannel}! (Seeds latest video on first check.)`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === 'add-news') {
      const source = interaction.options.getString('source');
      const info = NEWS_SOURCES[source];
      await db.query(
        `INSERT INTO tracked_feeds (guild_id, kind, target, label, channel_id, last_item_id, created_at)
         VALUES ($1, 'news', $2, $3, $4, NULL, $5)`,
        [interaction.guildId, source, info.label, targetChannel.id, Date.now()]
      );
      return interaction.reply({
        content: `📰 Tracking **${info.label}** in ${targetChannel}! Alerts check every 15 minutes.`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === 'list') {
      const res = await db.query('SELECT * FROM tracked_feeds WHERE guild_id = $1 ORDER BY id ASC', [interaction.guildId]);
      if (res.rows.length === 0) {
        return interaction.reply({ content: 'No feeds tracked yet. Try `/feeds add-news` or `/feeds add-anime`!', flags: MessageFlags.Ephemeral });
      }
      const lines = res.rows.map(f => `**#${f.id}** • \`${f.kind}\` **${f.label}** → <#${f.channel_id}>`);
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle('📡 Tracked Live Feeds')
        .setDescription(lines.join('\n'))
        .setTimestamp();
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    if (sub === 'remove') {
      const id = interaction.options.getInteger('id');
      const res = await db.query('DELETE FROM tracked_feeds WHERE id = $1 AND guild_id = $2', [id, interaction.guildId]);
      return interaction.reply({
        content: res.rowCount > 0 ? `🗑️ Removed feed **#${id}**.` : `⚠️ Feed **#${id}** not found.`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === 'check-now') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const sent = await checkAllFeeds(interaction.client, interaction.guildId);
      return interaction.editReply({ content: `✅ Feed check complete. Posted **${sent}** new update(s).` });
    }

    if (sub === 'pings') {
      const enabled = interaction.options.getBoolean('enabled');
      await updateSetting(interaction.guildId, 'feed_role_pings', enabled);
      return interaction.reply({
        content: enabled
          ? '🔔 Game role auto-pings on news feeds are now **enabled**.'
          : '🔕 Game role auto-pings on news feeds are now **disabled**.',
        flags: MessageFlags.Ephemeral
      });
    }
  }
};
