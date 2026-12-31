const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require('discord.js');

const waveMap = new Map();

function buildIntroPanelPayload() {
  const embed = new EmbedBuilder()
    .setColor(0x38BDF8)
    .setTitle('👋 Introduce Yourself!')
    .setDescription(
      'New to **THE DUDEs**? Tap the button below to drop a quick intro card so the squad knows what you play and can wave hello!'
    )
    .setFooter({ text: 'THE DUDEs • Community Intros' });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('intro_open')
      .setLabel('Introduce Yourself')
      .setEmoji('👋')
      .setStyle(ButtonStyle.Primary)
  );
  return { embeds: [embed], components: [row] };
}

async function handleIntroButton(interaction) {
  if (interaction.customId === 'intro_open') {
    const modal = new ModalBuilder()
      .setCustomId('intromodal_submit')
      .setTitle('Introduce Yourself to THE DUDEs');

    modal.addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('name').setLabel('Nickname / What should we call you?').setStyle(TextInputStyle.Short).setMaxLength(40).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('games').setLabel('Main games / anime you love').setStyle(TextInputStyle.Short).setMaxLength(120).setRequired(true)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('platform').setLabel('Platform & Region (e.g. PC / IST)').setStyle(TextInputStyle.Short).setMaxLength(60).setRequired(false)
      ),
      new ActionRowBuilder().addComponents(
        new TextInputBuilder().setCustomId('funfact').setLabel('Fun fact / One-liner').setStyle(TextInputStyle.Paragraph).setMaxLength(240).setRequired(false)
      )
    );
    return interaction.showModal(modal);
  }

  if (interaction.customId.startsWith('intro_wave_')) {
    const targetId = interaction.customId.replace('intro_wave_', '');
    const key = interaction.message.id;
    let wavers = waveMap.get(key);
    if (!wavers) { wavers = new Set(); waveMap.set(key, wavers); }
    if (wavers.has(interaction.user.id)) {
      return interaction.reply({ content: '👋 You already waved!', flags: MessageFlags.Ephemeral });
    }
    wavers.add(interaction.user.id);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`intro_wave_${targetId}`)
        .setLabel(`Wave (${wavers.size})`)
        .setEmoji('👋')
        .setStyle(ButtonStyle.Success)
    );
    await interaction.update({ components: [row] });
    return interaction.followUp({
      content: `👋 <@${interaction.user.id}> waved hello to <@${targetId}>!`,
      allowedMentions: { users: [targetId] }
    });
  }
}

async function handleIntroModal(interaction) {
  const name = interaction.fields.getTextInputValue('name');
  const games = interaction.fields.getTextInputValue('games');
  const platform = interaction.fields.getTextInputValue('platform') || 'Not specified';
  const funfact = interaction.fields.getTextInputValue('funfact') || 'Ready to squad up!';

  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle(`👋 Meet ${name}!`)
    .setDescription(funfact)
    .addFields(
      { name: '🎮 Main Games / Interests', value: games, inline: false },
      { name: '🕹️ Platform & Region', value: platform, inline: true },
      { name: '👤 Discord', value: `<@${interaction.user.id}>`, inline: true }
    )
    .setThumbnail(interaction.user.displayAvatarURL({ size: 256 }))
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`intro_wave_${interaction.user.id}`)
      .setLabel('Wave (0)')
      .setEmoji('👋')
      .setStyle(ButtonStyle.Success)
  );

  await interaction.channel.send({ embeds: [embed], components: [row] });
  return interaction.reply({ content: '✅ Your intro card is live!', flags: MessageFlags.Ephemeral });
}

module.exports = {
  buildIntroPanelPayload,
  handleIntroButton,
  handleIntroModal,
  data: new SlashCommandBuilder()
    .setName('intro')
    .setDescription('Post the interactive "Introduce Yourself" panel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addSubcommand(sub => sub.setName('setup').setDescription('Post the Introduce Yourself button panel in this channel')),

  async execute(interaction) {
    await interaction.channel.send(buildIntroPanelPayload());
    return interaction.reply({ content: '✅ Posted the **Introduce Yourself** panel!', flags: MessageFlags.Ephemeral });
  }
};
