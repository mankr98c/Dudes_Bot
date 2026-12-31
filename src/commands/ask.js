const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { isAIEnabled, missingKeyMessage, generateText, truncateForDiscord } = require('../utils/ai');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ask')
    .setDescription('Ask the AI gaming & anime assistant anything')
    .addStringOption(o =>
      o.setName('question').setDescription('Your question (Valo, Apex, Genshin, Fortnite, anime, etc.)').setRequired(true).setMaxLength(600)
    ),

  async execute(interaction) {
    if (!isAIEnabled()) {
      return interaction.reply({ content: missingKeyMessage(), flags: MessageFlags.Ephemeral });
    }
    const question = interaction.options.getString('question').trim();
    await interaction.deferReply();

    try {
      const answer = await generateText({ prompt: question, maxTokens: 700, temperature: 0.7 });
      const embed = new EmbedBuilder()
        .setColor(0x38BDF8)
        .setTitle('🤖 AI Answer')
        .setDescription(truncateForDiscord(answer, 4000))
        .addFields({ name: 'Asked by', value: `<@${interaction.user.id}> • *${question.slice(0, 180)}*` })
        .setFooter({ text: 'Powered by Gemini AI' })
        .setTimestamp();
      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      return interaction.editReply({ content: `⚠️ AI error: ${err.message}` });
    }
  }
};
