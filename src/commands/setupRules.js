const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');

const VERIFIED_ROLE_NAME = 'Verified';

function buildRulesComponents() {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('rules_agree')
        .setLabel('I Agree')
        .setEmoji('✅')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId('rules_disagree')
        .setLabel('Disagree')
        .setEmoji('❌')
        .setStyle(ButtonStyle.Danger)
    )
  ];
}

async function getOrCreateVerifiedRole(guild) {
  const roles = await guild.roles.fetch();
  let role = roles.find(
    (r) => !r.managed && r.id !== guild.id && r.name.toLowerCase() === VERIFIED_ROLE_NAME.toLowerCase()
  );
  if (!role) {
    role = await guild.roles.create({
      name: VERIFIED_ROLE_NAME,
      colors: { primaryColor: 0x2ecc71 },
      reason: 'Created Verified role for #rules Agree/Disagree verification'
    });
  }
  return role;
}

async function handleRulesButton(interaction) {
  const { customId, guild, member } = interaction;
  if (!guild || !member) return;

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const role = await getOrCreateVerifiedRole(guild);
  const hasRole = member.roles.cache.has(role.id);

  if (customId === 'rules_agree') {
    if (hasRole) {
      await interaction.editReply('✅ You have already accepted the rules! All server channels are unlocked for you.');
      return;
    }
    await member.roles.add(role, 'Accepted server rules');
    await interaction.editReply(
      '✅ **Welcome to THE DUDES!** You accepted the rules and unlocked the server channels.\n' +
      'Head over to **#pick-roles** (or **Channels & Roles**) to pick your games & interests for extra channels!'
    );
    return;
  }

  if (customId === 'rules_disagree') {
    if (hasRole) {
      await member.roles.remove(role, 'Disagreed with server rules');
    }
    await interaction.editReply(
      '❌ You must agree to the server rules to view the rest of **THE DUDES**.\n' +
      'Click **✅ I Agree** anytime once you are ready to join.'
    );
  }
}

module.exports = {
  buildRulesComponents,
  handleRulesButton,
  data: new SlashCommandBuilder()
    .setName('setup-rules')
    .setDescription('Deploy the official rules embed with Agree/Disagree buttons')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),

  async execute(interaction) {
    const embed = new EmbedBuilder()
      .setColor(0xe11d48)
      .setTitle('📜 THE DUDES — Official Server Rules & Guidelines')
      .setDescription(
        'Welcome to **THE DUDES**! To keep our community friendly, fun, and competitive, please review and abide by our rules below.\n\n' +
        '**1. Respect & Sportsmanship** 🤝\n' +
        '• Treat all members with respect. Toxic behavior, harassment, hate speech, racism, and sexism will result in an immediate ban.\n' +
        '• Keep banter friendly. Win or lose, maintain a positive GG mentality.\n\n' +
        '**2. Voice Channel (VC) Etiquette** 🎙️\n' +
        '• No mic spamming, ear rape, loud soundboards, or echoing in gaming VCs (especially during clutch/ranked moments).\n' +
        '• Respect room limits (e.g., Duo = 2, Apex = 3, Valo = 5).\n\n' +
        '**3. Clean Chat & Content** 💬\n' +
        '• Keep content in appropriate channels (e.g. anime talks in `#anime-stuffs`, clips in `#clips-and-highlights`).\n' +
        '• No NSFW, explicit, gore, or illegal content anywhere on the server.\n\n' +
        '**4. No Unsolicited Promotion or Spam** 🚫\n' +
        '• Do not advertise other Discord servers, YouTube/Twitch channels, or DM members with promo links without staff approval.\n\n' +
        '**5. Staff & Moderation** 🛡️\n' +
        '• Follow instructions from the Moderators and Admin team.\n' +
        '• If you encounter toxicity or rule violations, report them to staff rather than starting drama in chat.\n\n' +
        '👇 Click **✅ I Agree** below to unlock all server channels!'
      )
      .setFooter({ text: 'THE DUDES • Server Guidelines' })
      .setTimestamp();

    await interaction.channel.send({
      embeds: [embed],
      components: buildRulesComponents()
    });

    await interaction.reply({
      content: '✅ Rules embed with **Agree / Disagree** buttons has been posted to this channel!',
      flags: MessageFlags.Ephemeral
    });
  }
};
