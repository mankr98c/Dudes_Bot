const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { isAIEnabled, missingKeyMessage, generateJSON, truncateForDiscord } = require('../utils/ai');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('recommend')
    .setDescription('AI movie or anime matcher tailored to your mood/vibe')
    .addStringOption(o =>
      o.setName('type').setDescription('Movie or Anime?').setRequired(true)
        .addChoices({ name: '🍿 Movies', value: 'movie' }, { name: '⛩️ Anime', value: 'anime' })
    )
    .addStringOption(o =>
      o.setName('vibe').setDescription('e.g. dark thriller like Death Note, chill comedy, mind-bending sci-fi').setRequired(true).setMaxLength(200)
    ),

  async execute(interaction) {
    if (!isAIEnabled()) {
      return interaction.reply({ content: missingKeyMessage(), flags: MessageFlags.Ephemeral });
    }
    const type = interaction.options.getString('type');
    const vibe = interaction.options.getString('vibe').trim();
    await interaction.deferReply();

    try {
      const data = await generateJSON({
        prompt: `Recommend 4 great ${type} titles matching this vibe: "${vibe}".
Return STRICT JSON:
{ "picks": [{ "title": "name", "meta": "genre • length/episodes", "why": "1 short hype sentence" }] }`,
        maxTokens: 550,
        temperature: 0.8
      });

      const picks = Array.isArray(data?.picks) ? data.picks.slice(0, 5) : [];
      if (picks.length === 0) throw new Error('No picks returned');

      const lines = picks.map((p, i) => `**${i + 1}. ${p.title}** — _${p.meta}_\n${p.why}`);
      const embed = new EmbedBuilder()
        .setColor(type === 'anime' ? 0xA855F7 : 0xEAB308)
        .setTitle(`${type === 'anime' ? '⛩️' : '🍿'} AI ${type === 'anime' ? 'Anime' : 'Movie'} Picks`)
        .setDescription(truncateForDiscord(lines.join('\n\n'), 3900))
        .setFooter({ text: `Vibe: "${vibe.slice(0, 80)}" • Gemini AI` })
        .setTimestamp();
      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      return interaction.editReply({ content: `⚠️ Could not get recommendations: ${err.message}` });
    }
  }
};
