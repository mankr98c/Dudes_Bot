const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require('discord.js');
const db = require('../db');

const GENRES = ['Cyberpunk/Phonk', 'Gaming Hype', 'Lo-Fi', 'Anime OP', 'Chill'];

async function buildPlaylistPayload(guildId, genre = null) {
  const res = genre
    ? await db.query('SELECT * FROM playlist_tracks WHERE guild_id = $1 AND genre = $2 ORDER BY jsonb_array_length(upvotes) DESC, id DESC LIMIT 12', [guildId, genre])
    : await db.query('SELECT * FROM playlist_tracks WHERE guild_id = $1 ORDER BY jsonb_array_length(upvotes) DESC, id DESC LIMIT 12', [guildId]);

  const lines = res.rows.map(t => {
    const votes = Array.isArray(t.upvotes) ? t.upvotes : JSON.parse(t.upvotes || '[]');
    return `**#${t.id}** 🔥${votes.length} • [${t.title}](${t.url}) \`${t.genre}\` — <@${t.added_by}>`;
  });

  const embed = new EmbedBuilder()
    .setColor(0x00F0FF)
    .setTitle(`🎧 THE DUDEs Playlist${genre ? ` • ${genre}` : ''}`)
    .setDescription(lines.length ? lines.join('\n').slice(0, 3900) : '*No tracks here yet — tap **➕ Add Track** below!*')
    .setFooter({ text: 'Filter by vibe, drop a new track, or roll a Random Vibe!' });

  const selectRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('pl_filter')
      .setPlaceholder('Filter by genre...')
      .addOptions([
        { label: 'All Vibes', value: 'ALL', emoji: '🎶', default: !genre },
        ...GENRES.map(g => ({ label: g, value: g, emoji: '🎧', default: genre === g }))
      ])
  );
  const btnRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('pl_add').setLabel('Add Track').setEmoji('➕').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('pl_rand').setLabel('Random Vibe').setEmoji('🎲').setStyle(ButtonStyle.Primary)
  );
  return { embeds: [embed], components: [selectRow, btnRow] };
}

async function handlePlaylistButton(interaction) {
  if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Playlist requires PostgreSQL.', flags: MessageFlags.Ephemeral });

  if (interaction.customId === 'pl_add') {
    const modal = new ModalBuilder().setCustomId('plmodal_add').setTitle('Add Track to Playlist').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Song / Artist Name').setStyle(TextInputStyle.Short).setMaxLength(80).setRequired(true)),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('url').setLabel('YouTube or Spotify URL').setStyle(TextInputStyle.Short).setMaxLength(200).setRequired(true).setPlaceholder('https://...')),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('genre').setLabel('Genre (Cyberpunk/Phonk, Gaming Hype, Lo-Fi, Anime OP, Chill)').setStyle(TextInputStyle.Short).setMaxLength(30).setRequired(true).setValue('Cyberpunk/Phonk'))
    );
    return interaction.showModal(modal);
  }

  if (interaction.customId === 'pl_rand') {
    const res = await db.query('SELECT * FROM playlist_tracks WHERE guild_id = $1 ORDER BY RANDOM() LIMIT 1', [interaction.guildId]);
    const t = res.rows[0];
    if (!t) return interaction.reply({ content: '🎧 Playlist is empty — tap **➕ Add Track**!', flags: MessageFlags.Ephemeral });
    const votes = Array.isArray(t.upvotes) ? t.upvotes : JSON.parse(t.upvotes || '[]');
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`pl_up_${t.id}`).setLabel(`Upvote (${votes.length})`).setEmoji('🔥').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setLabel('Open Track').setStyle(ButtonStyle.Link).setURL(t.url)
    );
    return interaction.reply({
      content: `🎶 **Random Vibe (${t.genre}):** **[${t.title}](${t.url})** — added by <@${t.added_by}>`,
      components: [row]
    });
  }

  const id = Number(interaction.customId.replace('pl_up_', ''));
  const res = await db.query('SELECT * FROM playlist_tracks WHERE id = $1 AND guild_id = $2', [id, interaction.guildId]);
  const t = res.rows[0];
  if (!t) return interaction.reply({ content: '⚠️ Track not found.', flags: MessageFlags.Ephemeral });

  const votes = Array.isArray(t.upvotes) ? t.upvotes : JSON.parse(t.upvotes || '[]');
  const idx = votes.indexOf(interaction.user.id);
  if (idx >= 0) votes.splice(idx, 1);
  else votes.push(interaction.user.id);

  await db.query('UPDATE playlist_tracks SET upvotes = $1 WHERE id = $2', [JSON.stringify(votes), id]);
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`pl_up_${id}`).setLabel(`Upvote (${votes.length})`).setEmoji('🔥').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setLabel('Open Track').setStyle(ButtonStyle.Link).setURL(t.url)
  );
  return interaction.update({ components: [row] });
}

async function handlePlaylistSelect(interaction) {
  const val = interaction.values[0];
  const genre = val === 'ALL' ? null : val;
  const payload = await buildPlaylistPayload(interaction.guildId, genre);
  return interaction.update(payload);
}

async function handlePlaylistModal(interaction) {
  const title = interaction.fields.getTextInputValue('title').trim().slice(0, 80);
  const url = interaction.fields.getTextInputValue('url').trim();
  const rawGenre = interaction.fields.getTextInputValue('genre').trim().toLowerCase();
  const genre = GENRES.find(g => g.toLowerCase() === rawGenre || g.toLowerCase().includes(rawGenre.split('/')[0])) || 'Chill';

  if (!/^https?:\/\/\S+$/i.test(url)) {
    return interaction.reply({ content: '⚠️ Please enter a valid `https://` URL.', flags: MessageFlags.Ephemeral });
  }
  const ins = await db.query(
    `INSERT INTO playlist_tracks (guild_id, title, url, genre, added_by, upvotes, created_at)
     VALUES ($1,$2,$3,$4,$5,'[]'::jsonb,$6) RETURNING id`,
    [interaction.guildId, title, url, genre, interaction.user.id, Date.now()]
  );
  const id = ins.rows[0].id;
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`pl_up_${id}`).setLabel('Upvote (0)').setEmoji('🔥').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setLabel('Open Track').setStyle(ButtonStyle.Link).setURL(url)
  );
  return interaction.reply({
    embeds: [new EmbedBuilder().setColor(0xB026FF).setTitle(`🎧 Added to Playlist (#${id})`).setDescription(`**[${title}](${url})**\nTag: \`${genre}\` • By <@${interaction.user.id}>`)],
    components: [row]
  });
}

module.exports = {
  buildPlaylistPayload,
  handlePlaylistButton,
  handlePlaylistSelect,
  handlePlaylistModal,
  data: new SlashCommandBuilder()
    .setName('playlist')
    .setDescription('Interactive shared music & anime OP library')
    .addSubcommand(sub =>
      sub.setName('add').setDescription('Add a YouTube or Spotify link')
        .addStringOption(o => o.setName('title').setDescription('Song / artist name').setRequired(true))
        .addStringOption(o => o.setName('url').setDescription('https://... link').setRequired(true))
        .addStringOption(o =>
          o.setName('genre').setDescription('Vibe tag').setRequired(true)
            .addChoices(...GENRES.map(g => ({ name: g, value: g })))
        )
    )
    .addSubcommand(sub =>
      sub.setName('list').setDescription('Browse the interactive playlist with genre filters & buttons')
        .addStringOption(o =>
          o.setName('genre').setDescription('Filter by vibe').setRequired(false)
            .addChoices(...GENRES.map(g => ({ name: g, value: g })))
        )
    )
    .addSubcommand(sub =>
      sub.setName('random').setDescription('Pick a random track for the VC!')
        .addStringOption(o =>
          o.setName('genre').setDescription('Optional vibe filter').setRequired(false)
            .addChoices(...GENRES.map(g => ({ name: g, value: g })))
        )
    )
    .addSubcommand(sub =>
      sub.setName('remove').setDescription('Remove a track you added (by ID)')
        .addIntegerOption(o => o.setName('id').setDescription('Track ID').setRequired(true))
    ),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Playlist requires PostgreSQL.', flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    const { guildId, user } = interaction;

    if (sub === 'add') {
      const title = interaction.options.getString('title').slice(0, 80);
      const url = interaction.options.getString('url').trim();
      const genre = interaction.options.getString('genre');
      if (!/^https?:\/\/\S+$/i.test(url)) {
        return interaction.reply({ content: '⚠️ Please provide a valid `https://` URL.', flags: MessageFlags.Ephemeral });
      }
      const ins = await db.query(
        `INSERT INTO playlist_tracks (guild_id, title, url, genre, added_by, upvotes, created_at)
         VALUES ($1,$2,$3,$4,$5,'[]'::jsonb,$6) RETURNING id`,
        [guildId, title, url, genre, user.id, Date.now()]
      );
      const id = ins.rows[0].id;
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`pl_up_${id}`).setLabel('Upvote (0)').setEmoji('🔥').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setLabel('Open Track').setStyle(ButtonStyle.Link).setURL(url)
      );
      return interaction.reply({
        embeds: [new EmbedBuilder().setColor(0xB026FF).setTitle(`🎧 Added to THE DUDEs Playlist (#${id})`).setDescription(`**[${title}](${url})**\nTag: \`${genre}\` • By <@${user.id}>`)],
        components: [row]
      });
    }

    if (sub === 'remove') {
      const id = interaction.options.getInteger('id');
      const r = await db.query('DELETE FROM playlist_tracks WHERE id = $1 AND guild_id = $2 AND added_by = $3', [id, guildId, user.id]);
      return interaction.reply({ content: r.rowCount ? `🗑️ Removed track **#${id}**.` : `⚠️ Track **#${id}** not found (or not added by you).`, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'random') {
      const genre = interaction.options.getString('genre');
      const res = genre
        ? await db.query('SELECT * FROM playlist_tracks WHERE guild_id = $1 AND genre = $2 ORDER BY RANDOM() LIMIT 1', [guildId, genre])
        : await db.query('SELECT * FROM playlist_tracks WHERE guild_id = $1 ORDER BY RANDOM() LIMIT 1', [guildId]);
      const t = res.rows[0];
      if (!t) return interaction.reply({ content: '🎧 No tracks yet — try `/playlist add`!', flags: MessageFlags.Ephemeral });
      const votes = Array.isArray(t.upvotes) ? t.upvotes : JSON.parse(t.upvotes || '[]');
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`pl_up_${t.id}`).setLabel(`Upvote (${votes.length})`).setEmoji('🔥').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setLabel('Open Track').setStyle(ButtonStyle.Link).setURL(t.url)
      );
      return interaction.reply({
        content: `🎶 **Random Vibe (${t.genre}):** **[${t.title}](${t.url})** — added by <@${t.added_by}>`,
        components: [row]
      });
    }

    const payload = await buildPlaylistPayload(guildId, interaction.options.getString('genre'));
    return interaction.reply(payload);
  }
};
