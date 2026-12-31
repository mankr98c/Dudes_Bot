const {
  SlashCommandBuilder,
  ModalBuilder,
  ActionRowBuilder,
  TextInputBuilder,
  TextInputStyle,
  AttachmentBuilder
} = require('discord.js');
const { MEME_TEMPLATES, renderMemePng } = require('../utils/extraCards');

async function handleMemeModal(interaction) {
  await interaction.deferReply();
  const template = interaction.customId.replace('mememodal_', '');
  const top = interaction.fields.getTextInputValue('top') || '';
  const bottom = interaction.fields.getTextInputValue('bottom') || '';
  const png = await renderMemePng({
    template,
    top,
    bottom,
    author: interaction.member?.displayName || interaction.user.username
  });
  return interaction.editReply({ files: [new AttachmentBuilder(png, { name: 'meme.png' })] });
}

module.exports = {
  handleMemeModal,
  data: new SlashCommandBuilder()
    .setName('meme')
    .setDescription('Generate an instant Cyberpunk PNG meme right inside Discord!')
    .addStringOption(o =>
      o.setName('template').setDescription('Color template').setRequired(false)
        .addChoices(...Object.entries(MEME_TEMPLATES).map(([k, v]) => ({ name: v.label, value: k })))
    ),

  async execute(interaction) {
    const template = interaction.options.getString('template') || 'nightcity';
    const modal = new ModalBuilder()
      .setCustomId(`mememodal_${template}`)
      .setTitle('Cyberpunk Meme Caption Studio')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('top').setLabel('Top Caption').setStyle(TextInputStyle.Short).setMaxLength(72).setRequired(true).setPlaceholder('WHEN TEAMMATES PUSH ALONE')
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('bottom').setLabel('Bottom Caption').setStyle(TextInputStyle.Short).setMaxLength(72).setRequired(true).setPlaceholder('AND BLAME MY HEALS')
        )
      );
    return interaction.showModal(modal);
  }
};
