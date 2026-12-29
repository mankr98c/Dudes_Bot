const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const {
  VALORANT_MAPS,
  VALORANT_AGENTS,
  APEX_LEGENDS,
  APEX_DROPS,
  FORTNITE_DROPS,
  pickRandom
} = require('../utils/gameData');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('random')
    .setDescription('Randomizer for Valorant, Apex, Fortnite, or a custom choice')
    .addStringOption(opt =>
      opt
        .setName('type')
        .setDescription('What should I pick randomly?')
        .setRequired(true)
        .addChoices(
          { name: '🎯 Valorant Map', value: 'valo_map' },
          { name: '🎯 Valorant Agent', value: 'valo_agent' },
          { name: '🪂 Apex Legend', value: 'apex_legend' },
          { name: '🪂 Apex Drop Spot', value: 'apex_drop' },
          { name: '🏆 Fortnite Drop Style', value: 'fn_drop' },
          { name: '🎲 Custom List (use options field)', value: 'custom' }
        )
    )
    .addStringOption(opt =>
      opt
        .setName('options')
        .setDescription('For Custom List: comma-separated options (e.g. Valo, Apex, Movie)')
        .setRequired(false)
    ),

  async execute(interaction) {
    const type = interaction.options.getString('type');
    let title = '';
    let result = '';
    let color = 0x5865F2;

    if (type === 'valo_map') {
      title = '🎯 Random Valorant Map';
      result = pickRandom(VALORANT_MAPS);
      color = 0xFD4556;
    } else if (type === 'valo_agent') {
      title = '🎯 Random Valorant Agent';
      result = pickRandom(VALORANT_AGENTS);
      color = 0xFD4556;
    } else if (type === 'apex_legend') {
      title = '🪂 Random Apex Legend';
      result = pickRandom(APEX_LEGENDS);
      color = 0xE11D48;
    } else if (type === 'apex_drop') {
      title = '🪂 Random Apex Drop Spot';
      result = pickRandom(APEX_DROPS);
      color = 0xE11D48;
    } else if (type === 'fn_drop') {
      title = '🏆 Random Fortnite Drop';
      result = pickRandom(FORTNITE_DROPS);
      color = 0x00B4D8;
    } else {
      const raw = interaction.options.getString('options') || '';
      const choices = raw.split(',').map(s => s.trim()).filter(Boolean);
      if (choices.length < 2) {
        return interaction.reply({
          content: '⚠️ Provide at least 2 comma-separated choices in `options` (e.g. `Valo, Apex, Fortnite`).'
        });
      }
      title = '🎲 Random Pick';
      result = pickRandom(choices);
    }

    const embed = new EmbedBuilder()
      .setColor(color)
      .setTitle(title)
      .setDescription(`## ${result}`)
      .setFooter({ text: `Requested by ${interaction.user.username}` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }
};
