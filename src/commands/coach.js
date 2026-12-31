const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const {
  isAIEnabled,
  missingKeyMessage,
  generateText,
  downloadAttachmentAsInlineImage,
  truncateForDiscord
} = require('../utils/ai');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('coach')
    .setDescription('AI gaming coach — analyze a screenshot or gameplay question')
    .addStringOption(o =>
      o.setName('question').setDescription('What do you want feedback on? (e.g. review my scoreboard/artifact)').setRequired(false).setMaxLength(500)
    )
    .addAttachmentOption(o =>
      o.setName('screenshot').setDescription('Attach a scoreboard, artifact, loadout, or stats screenshot').setRequired(false)
    ),

  async execute(interaction) {
    if (!isAIEnabled()) {
      return interaction.reply({ content: missingKeyMessage(), flags: MessageFlags.Ephemeral });
    }
    const question = interaction.options.getString('question')?.trim();
    const screenshot = interaction.options.getAttachment('screenshot');
    if (!question && !screenshot) {
      return interaction.reply({
        content: '⚠️ Provide a `question` and/or attach a `screenshot` for coaching feedback!',
        flags: MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply();
    try {
      const image = screenshot ? await downloadAttachmentAsInlineImage(screenshot) : null;
      const prompt = question
        ? `As a supportive, sharp gaming coach for THE DUDES crew, analyze this and give 4-6 concise, actionable tips.\nPlayer question: ${question}`
        : 'As a supportive, sharp gaming coach for THE DUDES crew, analyze this screenshot (stats, build, scoreboard, or loadout) and give 4-6 concise, actionable tips.';

      const feedback = await generateText({
        prompt,
        image,
        maxTokens: 750,
        temperature: 0.6
      });

      const embed = new EmbedBuilder()
        .setColor(0x22C55E)
        .setTitle('🧠 AI Coaching Feedback')
        .setDescription(truncateForDiscord(feedback, 4000))
        .setFooter({ text: `Requested by ${interaction.user.username} • Gemini Vision` })
        .setTimestamp();
      if (screenshot?.url) embed.setThumbnail(screenshot.url);

      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      return interaction.editReply({ content: `⚠️ Coaching error: ${err.message}` });
    }
  }
};
