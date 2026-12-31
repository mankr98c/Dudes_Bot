const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../db');
const { addCoins } = require('../utils/economyHelper');
const { isAIEnabled, generateText, truncateForDiscord } = require('../utils/ai');
const { VALORANT_AGENTS, APEX_LEGENDS, pickRandom } = require('../utils/gameData');
const { getISTDayStr } = require('../utils/quests');

const FALLBACK_FORTUNES = [
  'The neon grid smiles on bold peeks today — trust your aim, ignore the bottom fragger.',
  'Your next gacha pull hums with violet light… maybe wait 10 minutes before wishing.',
  'Queue with your duo tonight; the algorithm owes you a green carpet.',
  'A silent lobby hides a cracked opponent — buy light shields and out-think them.'
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('fortune')
    .setDescription('Daily Cyberpunk fortune, lucky agent/legend pick & coin bonus!'),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Fortune requires PostgreSQL.', flags: MessageFlags.Ephemeral });
    const day = getISTDayStr();
    const ex = await db.query('SELECT last_day FROM fortune_claims WHERE guild_id = $1 AND user_id = $2', [interaction.guildId, interaction.user.id]);
    if (ex.rows[0]?.last_day === day) {
      return interaction.reply({ content: '🔮 You already pulled today’s Cyber-Fortune! Come back tomorrow (midnight IST).', flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply();
    await db.query(
      `INSERT INTO fortune_claims (guild_id, user_id, last_day) VALUES ($1,$2,$3)
       ON CONFLICT (guild_id, user_id) DO UPDATE SET last_day = EXCLUDED.last_day`,
      [interaction.guildId, interaction.user.id, day]
    );

    const bonus = 25 + Math.floor(Math.random() * 76); // 25..100
    await addCoins(interaction.guildId, interaction.user.id, bonus);

    const luckyAgent = pickRandom(VALORANT_AGENTS);
    const luckyLegend = pickRandom(APEX_LEGENDS);

    let line;
    if (isAIEnabled()) {
      try {
        line = await generateText({
          prompt: `Write ONE cool, funny 1-sentence Cyberpunk "daily gaming fortune" for ${interaction.user.username} in THE DUDEs Discord crew. Max 25 words.`,
          maxTokens: 70,
          temperature: 0.95
        });
      } catch {}
    }
    if (!line) line = pickRandom(FALLBACK_FORTUNES);

    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xB026FF)
          .setTitle(`🔮 ${interaction.user.username}'s Daily Cyber-Fortune`)
          .setDescription(`*"${truncateForDiscord(line.trim().replace(/^["']|["']$/g, ''), 260)}"*`)
          .addFields(
            { name: '🎯 Lucky Valo Agent', value: luckyAgent, inline: true },
            { name: '🪂 Lucky Apex Legend', value: luckyLegend, inline: true },
            { name: '🪙 Daily Bonus', value: `**+${bonus} 🪙**`, inline: true }
          )
          .setFooter({ text: `Resets daily at midnight IST • ${day}` })
      ]
    });
  }
};
