const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');

const GAME_ROLES = {
  Valorant: { name: 'Valorant', emoji: '🎯', slots: 5 },
  Apex: { name: 'Apex Legends', emoji: '🪂', slots: 3 },
  Genshin: { name: 'Genshin Impact', emoji: '✨', slots: 4 },
  Fortnite: { name: 'Fortnite', emoji: '🏆', slots: 4 },
  Mobile: { name: 'Mobile Games', emoji: '📱', slots: 4 },
  Movie: { name: 'Movie Night', emoji: '🎬', slots: 10 },
  Anime: { name: 'Anime Lounge', emoji: '⛩️', slots: 10 }
};

const activeChecks = new Map();

function buildRCEmbed(rc) {
  const ready = rc.ready.map(u => `<@${u}>`).join(', ') || '*Nobody yet*';
  const soon = rc.soon.map(u => `<@${u}>`).join(', ') || '*None*';
  const out = rc.out.map(u => `<@${u}>`).join(', ') || '*None*';
  const full = rc.ready.length >= rc.slots;

  return new EmbedBuilder()
    .setColor(full ? 0x22C55E : 0x38BDF8)
    .setTitle(`${rc.emoji} Ready Check — ${rc.game} (${rc.ready.length}/${rc.slots})`)
    .setDescription(
      (rc.note ? `> ${rc.note}\n\n` : '') +
      `✅ **Ready Now (${rc.ready.length}):** ${ready}\n` +
      `⏰ **In 15 min (${rc.soon.length}):** ${soon}\n` +
      `❌ **Can't (${rc.out.length}):** ${out}`
    )
    .setFooter({ text: full ? 'Squad is FULL! Hop in VC!' : `Started by ${rc.hostName}` })
    .setTimestamp();
}

function buildRCComponents(id) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`rc_${id}_ready`).setLabel('Ready Now').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`rc_${id}_soon`).setLabel('In 15m').setEmoji('⏰').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`rc_${id}_out`).setLabel("Can't").setEmoji('❌').setStyle(ButtonStyle.Secondary)
    )
  ];
}

async function handleReadyCheckButton(interaction) {
  const [, id, status] = interaction.customId.split('_');
  const rc = activeChecks.get(id);
  if (!rc) {
    return interaction.reply({ content: '⌛ This ready check has expired.', flags: MessageFlags.Ephemeral });
  }
  const uid = interaction.user.id;
  rc.ready = rc.ready.filter(u => u !== uid);
  rc.soon = rc.soon.filter(u => u !== uid);
  rc.out = rc.out.filter(u => u !== uid);
  if (status === 'ready') rc.ready.push(uid);
  else if (status === 'soon') rc.soon.push(uid);
  else rc.out.push(uid);
  return interaction.update({ embeds: [buildRCEmbed(rc)], components: buildRCComponents(id) });
}

module.exports = {
  handleReadyCheckButton,
  data: new SlashCommandBuilder()
    .setName('ready-check')
    .setDescription('Quick squad roll call with Ready / In 15m / Can’t buttons')
    .addStringOption(o =>
      o.setName('game').setDescription('Game or activity').setRequired(true)
        .addChoices(
          { name: '🎯 Valorant', value: 'Valorant' },
          { name: '🪂 Apex Legends', value: 'Apex' },
          { name: '✨ Genshin Impact', value: 'Genshin' },
          { name: '🏆 Fortnite', value: 'Fortnite' },
          { name: '📱 Mobile Games', value: 'Mobile' },
          { name: '🎬 Movie Night', value: 'Movie' },
          { name: '⛩️ Anime Night', value: 'Anime' }
        )
    )
    .addIntegerOption(o => o.setName('slots').setDescription('Target squad size').setMinValue(2).setMaxValue(20).setRequired(false))
    .addStringOption(o => o.setName('note').setDescription('Optional note (e.g. "Comp climb")').setRequired(false)),

  async execute(interaction) {
    const game = interaction.options.getString('game');
    const meta = GAME_ROLES[game];
    const slots = interaction.options.getInteger('slots') || meta.slots;
    const note = interaction.options.getString('note') || '';
    const id = String(Date.now()) + Math.floor(Math.random() * 100);

    const rc = {
      id,
      game: meta.name,
      emoji: meta.emoji,
      slots,
      note,
      hostName: interaction.member?.displayName || interaction.user.username,
      ready: [interaction.user.id],
      soon: [],
      out: []
    };
    activeChecks.set(id, rc);

    const role = interaction.guild.roles.cache.find(
      r => !r.managed && r.id !== interaction.guild.id && r.name.toLowerCase() === meta.name.toLowerCase()
    );
    return interaction.reply({
      content: role ? `<@&${role.id}> — Roll call!` : 'Roll call!',
      embeds: [buildRCEmbed(rc)],
      components: buildRCComponents(id),
      allowedMentions: role ? { roles: [role.id] } : {}
    });
  }
};
