const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder } = require('discord.js');
const db = require('../db');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('clip-winner')
    .setDescription('Announce the top-voted Clip of the Week (or top suggestion)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addStringOption(opt =>
      opt
        .setName('kind')
        .setDescription('Tally clips or suggestions?')
        .addChoices(
          { name: '🎬 Clip of the Week', value: 'clip' },
          { name: '💡 Top Suggestion', value: 'suggestion' }
        )
        .setRequired(false)
    )
    .addIntegerOption(opt =>
      opt
        .setName('days')
        .setDescription('Look back how many days? (default: 7)')
        .setMinValue(1)
        .setMaxValue(30)
        .setRequired(false)
    ),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({ content: '⚠️ Database is not connected right now.' });
    }

    const kind = interaction.options.getString('kind') || 'clip';
    const days = interaction.options.getInteger('days') || 7;
    const since = Date.now() - days * 24 * 60 * 60 * 1000;

    const res = await db.query(
      `SELECT *, (upvotes - downvotes) AS score
       FROM clip_votes
       WHERE guild_id = $1 AND kind = $2 AND created_at >= $3
       ORDER BY score DESC, upvotes DESC
       LIMIT 3`,
      [interaction.guildId, kind, since]
    );

    if (res.rows.length === 0) {
      return interaction.reply({
        content: `No tracked ${kind}s found in the last **${days}** day(s). Post in your clips/suggestions channel to start voting!`
      });
    }

    const medals = ['🥇', '🥈', '🥉'];
    const lines = res.rows.map((row, idx) =>
      `${medals[idx]} <@${row.author_id}> — Score: **${row.score}** (⬆️ ${row.upvotes} / ⬇️ ${row.downvotes}) • [Jump](${row.jump_url})`
    );

    const embed = new EmbedBuilder()
      .setColor(0xF59E0B)
      .setTitle(kind === 'clip' ? `🎬 Clip of the Week (Last ${days}d)` : `💡 Top Suggestions (Last ${days}d)`)
      .setDescription(lines.join('\n\n'))
      .setFooter({ text: 'Auto-tracked via ⬆️ / ⬇️ reactions' })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }
};
