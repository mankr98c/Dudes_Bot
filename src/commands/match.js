const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../db');

const GAME_CHOICES = [
  { name: '🎯 Valorant', value: 'Valorant' },
  { name: '🪂 Apex Legends', value: 'Apex Legends' },
  { name: '🏆 Fortnite', value: 'Fortnite' },
  { name: '📱 BGMI', value: 'BGMI' },
  { name: '🎮 Other', value: 'Other' }
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('match')
    .setDescription('Track custom scrims, ranked squads & win-loss records')
    .addSubcommand(sub =>
      sub
        .setName('log')
        .setDescription('Log a match result')
        .addStringOption(o => o.setName('game').setDescription('Game').setRequired(true).addChoices(...GAME_CHOICES))
        .addStringOption(o =>
          o.setName('result').setDescription('Match outcome').setRequired(true)
            .addChoices({ name: '✅ Win', value: 'win' }, { name: '❌ Loss', value: 'loss' }, { name: '🤝 Draw', value: 'draw' })
        )
        .addStringOption(o => o.setName('score').setDescription('Score / placement (e.g. 13-9 or #1 Victory)').setRequired(false))
        .addStringOption(o => o.setName('notes').setDescription('MVP / map / notes').setRequired(false))
    )
    .addSubcommand(sub =>
      sub
        .setName('stats')
        .setDescription('Show win-loss record & win rate')
        .addStringOption(o => o.setName('game').setDescription('Filter by game').addChoices(...GAME_CHOICES).setRequired(false))
    )
    .addSubcommand(sub =>
      sub
        .setName('history')
        .setDescription('Show the last 10 logged matches')
        .addStringOption(o => o.setName('game').setDescription('Filter by game').addChoices(...GAME_CHOICES).setRequired(false))
    ),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({ content: '⚠️ Database is not connected right now.', flags: MessageFlags.Ephemeral });
    }
    const sub = interaction.options.getSubcommand();

    if (sub === 'log') {
      const game = interaction.options.getString('game');
      const result = interaction.options.getString('result');
      const score = interaction.options.getString('score') || '';
      const notes = interaction.options.getString('notes') || '';

      await db.query(
        `INSERT INTO matches (guild_id, game, result, score, notes, players, recorded_by, created_at)
         VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8)`,
        [interaction.guildId, game, result, score, notes, JSON.stringify([interaction.user.id]), interaction.user.id, Date.now()]
      );

      const emoji = result === 'win' ? '✅' : result === 'loss' ? '❌' : '🤝';
      const color = result === 'win' ? 0x22C55E : result === 'loss' ? 0xEF4444 : 0xF59E0B;
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(color)
            .setTitle(`${emoji} Match Logged — ${game} (${result.toUpperCase()})`)
            .setDescription(`${score ? `**Score:** ${score}\n` : ''}${notes ? `**Notes:** ${notes}\n` : ''}Logged by <@${interaction.user.id}>`)
            .setTimestamp()
        ]
      });
    }

    const game = interaction.options.getString('game');
    if (sub === 'stats') {
      const res = game
        ? await db.query('SELECT game, result, COUNT(*)::int AS cnt FROM matches WHERE guild_id = $1 AND game = $2 GROUP BY game, result', [interaction.guildId, game])
        : await db.query('SELECT game, result, COUNT(*)::int AS cnt FROM matches WHERE guild_id = $1 GROUP BY game, result', [interaction.guildId]);

      if (res.rows.length === 0) return interaction.reply({ content: 'No matches logged yet! Use `/match log`.' });

      const byGame = {};
      for (const r of res.rows) {
        byGame[r.game] ||= { win: 0, loss: 0, draw: 0 };
        byGame[r.game][r.result] = r.cnt;
      }

      const lines = Object.entries(byGame).map(([g, s]) => {
        const total = s.win + s.loss + s.draw;
        const wr = total > 0 ? Math.round((s.win / total) * 100) : 0;
        return `**${g}**: ${s.win}W - ${s.loss}L${s.draw ? ` - ${s.draw}D` : ''} (**${wr}%** WR)`;
      });

      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x5865F2)
            .setTitle('📈 Server Match Stats')
            .setDescription(lines.join('\n'))
            .setTimestamp()
        ]
      });
    }

    const res = game
      ? await db.query('SELECT * FROM matches WHERE guild_id = $1 AND game = $2 ORDER BY id DESC LIMIT 10', [interaction.guildId, game])
      : await db.query('SELECT * FROM matches WHERE guild_id = $1 ORDER BY id DESC LIMIT 10', [interaction.guildId]);

    if (res.rows.length === 0) return interaction.reply({ content: 'No matches logged yet!' });
    const lines = res.rows.map(m => {
      const icon = m.result === 'win' ? '✅' : m.result === 'loss' ? '❌' : '🤝';
      return `${icon} **${m.game}**${m.score ? ` (${m.score})` : ''}${m.notes ? ` — ${m.notes}` : ''} • <t:${Math.floor(Number(m.created_at) / 1000)}:R>`;
    });

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle(`🕒 Recent Matches${game ? ` (${game})` : ''}`)
          .setDescription(lines.join('\n'))
      ]
    });
  }
};
