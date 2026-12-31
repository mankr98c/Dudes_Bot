const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { isAIEnabled, missingKeyMessage, generateText, truncateForDiscord } = require('../utils/ai');
const config = require('../config');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('summarize')
    .setDescription('Summarize recent messages in this channel ("What did I miss?")')
    .addIntegerOption(o =>
      o.setName('messages').setDescription('How many recent messages to summarize (10–100, default 40)').setMinValue(10).setMaxValue(100).setRequired(false)
    ),

  async execute(interaction) {
    if (!isAIEnabled()) {
      return interaction.reply({ content: missingKeyMessage(), flags: MessageFlags.Ephemeral });
    }
    const count = interaction.options.getInteger('messages') || 40;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const fetched = await interaction.channel.messages.fetch({ limit: count });
      const transcript = [...fetched.values()]
        .reverse()
        .filter(m => !m.author.bot && m.content?.trim())
        .map(m => `${m.member?.displayName || m.author.username}: ${m.content.replace(/\s+/g, ' ').slice(0, 260)}`)
        .join('\n');

      if (!transcript || transcript.length < 20) {
        return interaction.editReply({ content: '⚠️ Not enough text messages here to summarize.' });
      }

      const summary = await generateText({
        model: config.geminiFastModel,
        prompt: `Summarize this Discord chat into 4–6 crisp bullet points covering key topics, decisions, plans, and links. Be concise.\n\n${transcript.slice(-12000)}`,
        maxTokens: 500,
        temperature: 0.4
      });

      const embed = new EmbedBuilder()
        .setColor(0xA855F7)
        .setTitle(`📝 Summary of #${interaction.channel.name}`)
        .setDescription(truncateForDiscord(summary, 3900))
        .setFooter({ text: `Summarized last ${count} messages • Gemini AI` })
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      return interaction.editReply({ content: `⚠️ Could not summarize chat: ${err.message}` });
    }
  }
};
