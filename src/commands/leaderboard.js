const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../db');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Show the top 10 most active members in THE DUDES')
    .addStringOption(opt =>
      opt
        .setName('sort')
        .setDescription('Sort by XP or Voice Time')
        .addChoices(
          { name: '✨ Total XP', value: 'xp' },
          { name: '🎙️ Voice Time', value: 'voice' }
        )
        .setRequired(false)
    ),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({
        content: '⚠️ Database is not connected right now — leaderboard requires PostgreSQL.',
        flags: MessageFlags.Ephemeral
      });
    }

    const sort = interaction.options.getString('sort') || 'xp';
    const orderCol = sort === 'voice' ? 'voice_minutes' : 'xp';

    const res = await db.query(
      `SELECT user_id, xp, level, messages, voice_minutes
       FROM user_xp
       WHERE guild_id = $1 AND ${orderCol} > 0
       ORDER BY ${orderCol} DESC
       LIMIT 10`,
      [interaction.guildId]
    );

    if (res.rows.length === 0) {
      return interaction.reply({
        content: '📊 No XP recorded yet! Start chatting or hanging out in voice channels to climb the board.'
      });
    }

    const medals = ['🥇', '🥈', '🥉'];
    const lines = res.rows.map((row, idx) => {
      const badge = medals[idx] || `**#${idx + 1}**`;
      const stat = sort === 'voice'
        ? `**${(Number(row.voice_minutes) / 60).toFixed(1)}h** (${row.voice_minutes}m) • Lvl ${row.level}`
        : `**${Number(row.xp).toLocaleString()} XP** • Lvl ${row.level} • ${row.messages} msgs`;
      return `${badge} <@${row.user_id}> — ${stat}`;
    });

    const embed = new EmbedBuilder()
      .setColor(0xF59E0B)
      .setTitle(sort === 'voice' ? '🎙️ Voice Time Leaderboard' : '🏆 THE DUDES XP Leaderboard')
      .setDescription(lines.join('\n'))
      .setFooter({ text: 'Earn XP from chatting (60s cooldown) and voice channels (10 XP/min)' })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }
};
