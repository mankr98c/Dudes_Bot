const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { isAIEnabled, missingKeyMessage, generateJSON, truncateForDiscord } = require('../utils/ai');

const GAME_COLORS = {
  'Genshin Impact': 0x38BDF8,
  Valorant: 0xFD4556,
  'Apex Legends': 0xE11D48,
  Fortnite: 0x00B4D8,
  'Mobile Games': 0xF59E0B
};

module.exports = {
  data: new SlashCommandBuilder()
    .setName('build')
    .setDescription('Get a structured AI build/loadout card for a character or agent')
    .addStringOption(o =>
      o.setName('game').setDescription('Game').setRequired(true).addChoices(
        { name: '✨ Genshin Impact', value: 'Genshin Impact' },
        { name: '🎯 Valorant', value: 'Valorant' },
        { name: '🪂 Apex Legends', value: 'Apex Legends' },
        { name: '🏆 Fortnite', value: 'Fortnite' },
        { name: '📱 BGMI / Mobile', value: 'Mobile Games' }
      )
    )
    .addStringOption(o =>
      o.setName('character').setDescription('Character, agent, legend, or playstyle (e.g. Furina, Omen, Wraith)').setRequired(true).setMaxLength(80)
    ),

  async execute(interaction) {
    if (!isAIEnabled()) {
      return interaction.reply({ content: missingKeyMessage(), flags: MessageFlags.Ephemeral });
    }
    const game = interaction.options.getString('game');
    const character = interaction.options.getString('character').trim();
    await interaction.deferReply();

    try {
      const card = await generateJSON({
        prompt: `Create a concise, accurate competitive build/guide card for "${character}" in ${game}.
Return STRICT JSON with this shape:
{
  "title": "short title",
  "role": "role / playstyle in 1 short line",
  "primary": "best weapons/loadout/artifacts as bullet lines",
  "stats_or_perks": "priority stats/talents/abilities/attachments as bullet lines",
  "team": "best teammates/synergies as 1-2 short lines",
  "tips": "3 short actionable tips as bullet lines"
}`,
        maxTokens: 700,
        temperature: 0.5
      });

      const embed = new EmbedBuilder()
        .setColor(GAME_COLORS[game] || 0x5865F2)
        .setTitle(`🛠️ ${game} Build — ${card.title || character}`)
        .setDescription(truncateForDiscord(card.role || '', 400))
        .addFields(
          { name: '⚔️ Weapons / Loadout / Gear', value: truncateForDiscord(card.primary || '-', 1000) },
          { name: '📊 Priority Stats / Perks / Kit', value: truncateForDiscord(card.stats_or_perks || '-', 1000) },
          { name: '👥 Best Synergies / Team', value: truncateForDiscord(card.team || '-', 600) },
          { name: '💡 Pro Tips', value: truncateForDiscord(card.tips || '-', 1000) }
        )
        .setFooter({ text: `Requested by ${interaction.user.username} • Gemini AI` })
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      return interaction.editReply({ content: `⚠️ Could not generate build card: ${err.message}` });
    }
  }
};
