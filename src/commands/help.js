const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { buildReadmeEmbeds } = require('./setupReadme');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('help')
    .setDescription('View all THE DUDES bot commands, features & live dashboard link'),

  async execute(interaction) {
    const embeds = buildReadmeEmbeds();
    // Show member-facing overview + gaming + community privately; add quick mention of new commands
    embeds[2].setDescription(
      embeds[2].data.description +
      '\n• **`/afk [reason]`** — Auto-reply when pinged while away.\n' +
      '• **`/remind me | list`** — Personal reminders.\n' +
      '• **`/tournament create | start | win`** — Single-elimination game night brackets.'
    );
    return interaction.reply({ embeds: [embeds[0], embeds[1], embeds[2]], flags: MessageFlags.Ephemeral });
  }
};
