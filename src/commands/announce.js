const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  EmbedBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');

const pendingMeta = new Map();

async function handleAnnounceModal(interaction) {
  const key = interaction.customId.replace('annmodal_', '');
  const meta = pendingMeta.get(key);
  pendingMeta.delete(key);

  const channelId = meta?.channelId || interaction.channelId;
  const roleId = meta?.roleId || null;

  const title = interaction.fields.getTextInputValue('ann_title').trim();
  const body = interaction.fields.getTextInputValue('ann_body').trim();
  const hexRaw = (interaction.fields.getTextInputValue('ann_color') || '').trim().replace(/^#/, '');
  const imageUrl = (interaction.fields.getTextInputValue('ann_image') || '').trim();
  const linkRaw = (interaction.fields.getTextInputValue('ann_link') || '').trim();

  const color = /^[0-9a-fA-F]{6}$/.test(hexRaw) ? parseInt(hexRaw, 16) : 0x5865F2;
  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setDescription(body)
    .setFooter({ text: `Posted by ${interaction.user.username}` })
    .setTimestamp();

  if (imageUrl && /^https?:\/\//i.test(imageUrl)) {
    embed.setImage(imageUrl);
  }

  const components = [];
  if (linkRaw.includes('|')) {
    const [label, url] = linkRaw.split('|').map(s => s.trim());
    if (label && /^https?:\/\//i.test(url)) {
      components.push(
        new ActionRowBuilder().addComponents(
          new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label.slice(0, 75)).setURL(url)
        )
      );
    }
  }

  const ch = interaction.guild.channels.cache.get(channelId) || await interaction.guild.channels.fetch(channelId).catch(() => null);
  if (!ch || !ch.isTextBased()) {
    return interaction.reply({ content: '⚠️ Target channel not found.', flags: MessageFlags.Ephemeral });
  }

  await ch.send({
    content: roleId ? `<@&${roleId}>` : undefined,
    embeds: [embed],
    components,
    allowedMentions: roleId ? { roles: [roleId] } : { parse: [] }
  });

  return interaction.reply({ content: `✅ Announcement posted in ${ch}!`, flags: MessageFlags.Ephemeral });
}

module.exports = {
  handleAnnounceModal,
  data: new SlashCommandBuilder()
    .setName('announce')
    .setDescription('Build and post a styled announcement embed with optional banner & link button')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addChannelOption(o =>
      o.setName('channel').setDescription('Target channel (defaults to current)').addChannelTypes(ChannelType.GuildText).setRequired(false)
    )
    .addRoleOption(o =>
      o.setName('ping_role').setDescription('Optional role to ping').setRequired(false)
    ),

  async execute(interaction) {
    const key = String(Date.now()) + Math.floor(Math.random() * 1000);
    const ch = interaction.options.getChannel('channel') || interaction.channel;
    const role = interaction.options.getRole('ping_role');
    pendingMeta.set(key, { channelId: ch.id, roleId: role?.id || null });

    const modal = new ModalBuilder()
      .setCustomId(`annmodal_${key}`)
      .setTitle('Create Styled Announcement')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('ann_title').setLabel('Title').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(150)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('ann_body').setLabel('Message Body (Markdown supported)').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(2000)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('ann_color').setLabel('Hex Color (optional, e.g. #5865F2)').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(7)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('ann_image').setLabel('Banner Image URL (optional)').setStyle(TextInputStyle.Short).setRequired(false)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('ann_link').setLabel('Link Button (optional: Label | https://...)').setStyle(TextInputStyle.Short).setRequired(false)
        )
      );

    return interaction.showModal(modal);
  }
};
