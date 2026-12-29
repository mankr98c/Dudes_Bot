const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../db');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('quote')
    .setDescription('Save and recall legendary THE DUDES moments & quotes')
    .addSubcommand(sub =>
      sub
        .setName('add')
        .setDescription('Add a memorable quote')
        .addStringOption(o => o.setName('text').setDescription('The quote').setRequired(true).setMaxLength(400))
        .addUserOption(o => o.setName('author').setDescription('Who said it?').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('random').setDescription('Pull a random saved quote')
    )
    .addSubcommand(sub =>
      sub.setName('list').setDescription('Show the latest 10 quotes')
    ),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({ content: '⚠️ Database is not connected right now.', flags: MessageFlags.Ephemeral });
    }
    const sub = interaction.options.getSubcommand();

    if (sub === 'add') {
      const text = interaction.options.getString('text').trim();
      const author = interaction.options.getUser('author');
      const res = await db.query(
        `INSERT INTO quotes (guild_id, author_id, added_by, content, created_at) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
        [interaction.guildId, author ? author.id : null, interaction.user.id, text, Date.now()]
      );
      const id = res.rows[0]?.id;
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xA855F7)
            .setTitle(`💬 Quote #${id} Saved`)
            .setDescription(`"${text}"\n— ${author ? `<@${author.id}>` : 'Unknown'}`)
            .setFooter({ text: `Added by ${interaction.user.username}` })
        ]
      });
    }

    if (sub === 'random') {
      const res = await db.query(
        'SELECT * FROM quotes WHERE guild_id = $1 ORDER BY RANDOM() LIMIT 1',
        [interaction.guildId]
      );
      const q = res.rows[0];
      if (!q) return interaction.reply({ content: 'No quotes saved yet! Add one with `/quote add`.' });
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xA855F7)
            .setTitle(`💬 Quote #${q.id}`)
            .setDescription(`"${q.content}"\n— ${q.author_id ? `<@${q.author_id}>` : 'Unknown'}`)
            .setTimestamp(Number(q.created_at))
        ]
      });
    }

    const res = await db.query(
      'SELECT * FROM quotes WHERE guild_id = $1 ORDER BY id DESC LIMIT 10',
      [interaction.guildId]
    );
    if (res.rows.length === 0) return interaction.reply({ content: 'No quotes saved yet!' });
    const lines = res.rows.map(q => `**#${q.id}** "${q.content}" — ${q.author_id ? `<@${q.author_id}>` : 'Unknown'}`);
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xA855F7)
          .setTitle('📖 Latest Quotes')
          .setDescription(lines.join('\n\n').slice(0, 4000))
      ]
    });
  }
};
