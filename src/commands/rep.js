const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../db');
const { trackQuestProgress } = require('../utils/quests');

const REP_COOLDOWN_MS = 20 * 60 * 60 * 1000;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('rep')
    .setDescription('Give +1 clutch/good-teammate karma & view the rep leaderboard')
    .addSubcommand(sub =>
      sub
        .setName('give')
        .setDescription('Give +1 rep to a teammate (once every 20h)')
        .addUserOption(o => o.setName('user').setDescription('Member to rep').setRequired(true))
    )
    .addSubcommand(sub =>
      sub
        .setName('check')
        .setDescription('Check someone’s reputation score')
        .addUserOption(o => o.setName('user').setDescription('Member to check').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('leaderboard').setDescription('Top 10 most repped teammates')
    ),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({ content: '⚠️ Reputation requires PostgreSQL.', flags: MessageFlags.Ephemeral });
    }
    const sub = interaction.options.getSubcommand();
    const { guildId, user } = interaction;

    if (sub === 'give') {
      const target = interaction.options.getUser('user');
      if (target.id === user.id || target.bot) {
        return interaction.reply({ content: '⚠️ Pick another human teammate to rep!', flags: MessageFlags.Ephemeral });
      }
      const giverRes = await db.query('SELECT last_given_at FROM user_rep WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
      const lastGiven = Number(giverRes.rows[0]?.last_given_at || 0);
      const elapsed = Date.now() - lastGiven;
      if (elapsed < REP_COOLDOWN_MS) {
        const nextUnix = Math.floor((lastGiven + REP_COOLDOWN_MS) / 1000);
        return interaction.reply({ content: `⏳ You can give rep again <t:${nextUnix}:R>.`, flags: MessageFlags.Ephemeral });
      }

      await db.query(
        `INSERT INTO user_rep (guild_id, user_id, rep, last_given_at)
         VALUES ($1,$2,0,$3)
         ON CONFLICT (guild_id, user_id) DO UPDATE SET last_given_at = EXCLUDED.last_given_at`,
        [guildId, user.id, Date.now()]
      );
      const rec = await db.query(
        `INSERT INTO user_rep (guild_id, user_id, rep, last_given_at)
         VALUES ($1,$2,1,0)
         ON CONFLICT (guild_id, user_id) DO UPDATE SET rep = user_rep.rep + 1
         RETURNING rep`,
        [guildId, target.id]
      );
      const q = await trackQuestProgress(interaction.guild, interaction.member, 'rep').catch(() => null);
      const qLine = q?.completed
        ? `\n✅ Quest complete: **${q.def.label}** (+${q.def.coins} 🪙, +${q.def.xp} XP)` +
          (q.allDone && q.streak > 0 ? ` • 🔥 Streak **${q.streak}d** (+150 🪙)!` : '')
        : '';
      return interaction.reply({
        content: `🤝 <@${user.id}> gave **+1 rep** to <@${target.id}>! Total rep: **${rec.rows[0].rep}**${qLine}`
      });
    }

    if (sub === 'check') {
      const target = interaction.options.getUser('user') || user;
      const res = await db.query('SELECT rep FROM user_rep WHERE guild_id = $1 AND user_id = $2', [guildId, target.id]);
      return interaction.reply({
        content: `🤝 **${target.username}** has **${Number(res.rows[0]?.rep || 0)}** reputation point(s).`
      });
    }

    const res = await db.query(
      'SELECT user_id, rep FROM user_rep WHERE guild_id = $1 AND rep > 0 ORDER BY rep DESC LIMIT 10',
      [guildId]
    );
    if (res.rows.length === 0) return interaction.reply({ content: 'No rep given yet! Try `/rep give`.' });
    const medals = ['🥇', '🥈', '🥉'];
    const lines = res.rows.map((r, i) => `${medals[i] || `**#${i + 1}**`} <@${r.user_id}> — **${r.rep}** rep`);
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(0x22C55E).setTitle('🤝 Top Teammates (Rep Leaderboard)').setDescription(lines.join('\n'))]
    });
  }
};
