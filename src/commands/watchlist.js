const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const db = require('../db');

async function handleWatchlistButton(interaction) {
  if (!db.isDBReady()) return;
  const id = parseInt(interaction.customId.replace('wl_watched_', ''), 10);
  if (Number.isNaN(id)) return;
  await db.query('UPDATE watchlist SET watched = TRUE WHERE id = $1 AND guild_id = $2', [id, interaction.guildId]);
  return interaction.update({
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('wl_done')
          .setLabel('Marked Watched')
          .setEmoji('✅')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true)
      )
    ]
  });
}

module.exports = {
  handleWatchlistButton,
  data: new SlashCommandBuilder()
    .setName('watchlist')
    .setDescription('Shared Movie & Anime backlog for Movie Nights')
    .addSubcommand(sub =>
      sub
        .setName('add')
        .setDescription('Add a movie or anime to the server watchlist')
        .addStringOption(o =>
          o.setName('kind').setDescription('Movie or Anime?').setRequired(true)
            .addChoices({ name: '🍿 Movie', value: 'movie' }, { name: '⛩️ Anime', value: 'anime' })
        )
        .addStringOption(o => o.setName('title').setDescription('Title').setRequired(true).setMaxLength(120))
    )
    .addSubcommand(sub =>
      sub
        .setName('list')
        .setDescription('View the unwatched backlog')
        .addStringOption(o =>
          o.setName('kind').setDescription('Filter by Movie or Anime').setRequired(false)
            .addChoices({ name: '🍿 Movies', value: 'movie' }, { name: '⛩️ Anime', value: 'anime' })
        )
    )
    .addSubcommand(sub =>
      sub
        .setName('pick')
        .setDescription('Randomly pick what to watch next')
        .addStringOption(o =>
          o.setName('kind').setDescription('Movie or Anime?').setRequired(false)
            .addChoices({ name: '🍿 Movie', value: 'movie' }, { name: '⛩️ Anime', value: 'anime' })
        )
    )
    .addSubcommand(sub =>
      sub
        .setName('remove')
        .setDescription('Remove or mark watched by ID')
        .addIntegerOption(o => o.setName('id').setDescription('ID from /watchlist list').setRequired(true))
    ),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({ content: '⚠️ Watchlist requires PostgreSQL.', flags: MessageFlags.Ephemeral });
    }
    const sub = interaction.options.getSubcommand();
    const kind = interaction.options.getString('kind');

    if (sub === 'add') {
      const title = interaction.options.getString('title').trim();
      const res = await db.query(
        'INSERT INTO watchlist (guild_id, kind, title, added_by, watched, created_at) VALUES ($1,$2,$3,$4,FALSE,$5) RETURNING id',
        [interaction.guildId, kind, title, interaction.user.id, Date.now()]
      );
      return interaction.reply({
        content: `${kind === 'anime' ? '⛩️' : '🍿'} Added **#${res.rows[0].id} ${title}** to the ${kind} watchlist!`
      });
    }

    if (sub === 'list') {
      const res = kind
        ? await db.query('SELECT * FROM watchlist WHERE guild_id = $1 AND kind = $2 AND watched = FALSE ORDER BY id ASC LIMIT 25', [interaction.guildId, kind])
        : await db.query('SELECT * FROM watchlist WHERE guild_id = $1 AND watched = FALSE ORDER BY id ASC LIMIT 25', [interaction.guildId]);

      if (res.rows.length === 0) {
        return interaction.reply({ content: 'Watchlist is empty! Add titles with `/watchlist add`.' });
      }
      const lines = res.rows.map(r => `**#${r.id}** ${r.kind === 'anime' ? '⛩️' : '🍿'} **${r.title}** _(by <@${r.added_by}>)_`);
      return interaction.reply({
        embeds: [new EmbedBuilder().setColor(0xEAB308).setTitle('🎬 THE DUDES Watchlist').setDescription(lines.join('\n'))]
      });
    }

    if (sub === 'pick') {
      const res = kind
        ? await db.query('SELECT * FROM watchlist WHERE guild_id = $1 AND kind = $2 AND watched = FALSE ORDER BY RANDOM() LIMIT 1', [interaction.guildId, kind])
        : await db.query('SELECT * FROM watchlist WHERE guild_id = $1 AND watched = FALSE ORDER BY RANDOM() LIMIT 1', [interaction.guildId]);

      const item = res.rows[0];
      if (!item) return interaction.reply({ content: 'No unwatched titles left! Add some with `/watchlist add`.' });

      const embed = new EmbedBuilder()
        .setColor(0xEAB308)
        .setTitle(`${item.kind === 'anime' ? '⛩️' : '🍿'} Tonight's Pick: ${item.title}`)
        .setDescription(`**#${item.id}** • Suggested by <@${item.added_by}>`);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`wl_watched_${item.id}`)
          .setLabel('Mark Watched')
          .setEmoji('✅')
          .setStyle(ButtonStyle.Success)
      );
      return interaction.reply({ embeds: [embed], components: [row] });
    }

    const id = interaction.options.getInteger('id');
    const del = await db.query('DELETE FROM watchlist WHERE id = $1 AND guild_id = $2', [id, interaction.guildId]);
    return interaction.reply({
      content: del.rowCount > 0 ? `🗑️ Removed **#${id}** from the watchlist.` : `⚠️ Item **#${id}** not found.`,
      flags: MessageFlags.Ephemeral
    });
  }
};
