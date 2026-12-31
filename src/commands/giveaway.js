const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const db = require('../db');

const activeGiveaways = new Map();

function buildGiveawayEmbed(gw, winners = null) {
  const endsUnix = Math.floor(gw.endsAt / 1000);
  const embed = new EmbedBuilder()
    .setColor(gw.ended ? 0x64748B : 0xF59E0B)
    .setTitle(`🎉 ${gw.ended ? '[ENDED] ' : ''}GIVEAWAY: ${gw.prize}`)
    .setDescription(
      gw.ended
        ? winners && winners.length > 0
          ? `🏆 **Winner(s):** ${winners.map(id => `<@${id}>`).join(', ')}\nEntries: **${gw.entries.length}**`
          : `No valid entries — giveaway ended with no winner.`
        : `Click **Enter Giveaway** below for a chance to win!\n\n` +
          `⏰ Ends: <t:${endsUnix}:R> (<t:${endsUnix}:F>)\n` +
          `🏆 Winners: **${gw.winnersCount}**\n` +
          `🎟️ Entries: **${gw.entries.length}**\n` +
          `👑 Host: <@${gw.hostId}>`
    )
    .setFooter({ text: gw.ended ? 'Giveaway ended' : 'THE DUDES Giveaways' })
    .setTimestamp();
  return embed;
}

function buildGiveawayComponents(ended = false) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('gw_enter')
        .setLabel(ended ? 'Ended' : 'Enter Giveaway')
        .setEmoji('🎉')
        .setStyle(ended ? ButtonStyle.Secondary : ButtonStyle.Success)
        .setDisabled(ended)
    )
  ];
}

async function saveGiveaway(gw) {
  activeGiveaways.set(gw.messageId, gw);
  if (db.isDBReady()) {
    await db.query(
      `INSERT INTO giveaways (message_id, channel_id, guild_id, host_id, prize, winners_count, entries, ends_at, ended, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)
       ON CONFLICT (message_id)
       DO UPDATE SET entries = EXCLUDED.entries, ended = EXCLUDED.ended`,
      [
        gw.messageId,
        gw.channelId,
        gw.guildId,
        gw.hostId,
        gw.prize,
        gw.winnersCount,
        JSON.stringify(gw.entries),
        gw.endsAt,
        Boolean(gw.ended),
        gw.createdAt || Date.now()
      ]
    ).catch(err => console.error('[GIVEAWAY DB ERROR]', err.message));
  }
}

async function getGiveaway(messageId) {
  if (activeGiveaways.has(messageId)) return activeGiveaways.get(messageId);
  if (db.isDBReady()) {
    const res = await db.query('SELECT * FROM giveaways WHERE message_id = $1', [messageId]);
    const row = res.rows[0];
    if (row) {
      const gw = {
        messageId: row.message_id,
        channelId: row.channel_id,
        guildId: row.guild_id,
        hostId: row.host_id,
        prize: row.prize,
        winnersCount: Number(row.winners_count),
        entries: Array.isArray(row.entries) ? row.entries : JSON.parse(row.entries || '[]'),
        endsAt: Number(row.ends_at),
        ended: Boolean(row.ended),
        createdAt: Number(row.created_at)
      };
      activeGiveaways.set(messageId, gw);
      return gw;
    }
  }
  return null;
}

async function handleGiveawayButton(interaction) {
  const gw = await getGiveaway(interaction.message.id);
  if (!gw) {
    return interaction.reply({ content: '⚠️ Giveaway not found.', flags: MessageFlags.Ephemeral });
  }
  if (gw.ended) {
    return interaction.reply({ content: '⌛ This giveaway has already ended.', flags: MessageFlags.Ephemeral });
  }

  const userId = interaction.user.id;
  if (gw.entries.includes(userId)) {
    gw.entries = gw.entries.filter(id => id !== userId);
    await saveGiveaway(gw);
    await interaction.update({ embeds: [buildGiveawayEmbed(gw)], components: buildGiveawayComponents(false) });
    return interaction.followUp({ content: '❌ You left the giveaway.', flags: MessageFlags.Ephemeral });
  }

  gw.entries.push(userId);
  await saveGiveaway(gw);
  await interaction.update({ embeds: [buildGiveawayEmbed(gw)], components: buildGiveawayComponents(false) });
  return interaction.followUp({ content: `🎟️ You entered **${gw.prize}**! Good luck!`, flags: MessageFlags.Ephemeral });
}

function pickWinners(entries, count) {
  const pool = [...new Set(entries)];
  const winners = [];
  while (winners.length < count && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    winners.push(pool.splice(idx, 1)[0]);
  }
  return winners;
}

module.exports = {
  activeGiveaways,
  buildGiveawayEmbed,
  buildGiveawayComponents,
  saveGiveaway,
  getGiveaway,
  handleGiveawayButton,
  pickWinners,
  data: new SlashCommandBuilder()
    .setName('giveaway')
    .setDescription('Start a button-entry giveaway with automatic winner selection')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageEvents)
    .addStringOption(o => o.setName('prize').setDescription('What are you giving away?').setRequired(true))
    .addIntegerOption(o => o.setName('duration_minutes').setDescription('Duration in minutes (1–10080)').setRequired(true).setMinValue(1).setMaxValue(10080))
    .addIntegerOption(o => o.setName('winners').setDescription('Number of winners (default 1, max 10)').setRequired(false).setMinValue(1).setMaxValue(10)),

  async execute(interaction) {
    const prize = interaction.options.getString('prize').trim();
    const duration = interaction.options.getInteger('duration_minutes');
    const winnersCount = interaction.options.getInteger('winners') || 1;
    const now = Date.now();

    const gw = {
      messageId: null,
      channelId: interaction.channelId,
      guildId: interaction.guildId,
      hostId: interaction.user.id,
      prize,
      winnersCount,
      entries: [],
      endsAt: now + duration * 60 * 1000,
      ended: false,
      createdAt: now
    };

    await interaction.reply({
      embeds: [buildGiveawayEmbed(gw)],
      components: buildGiveawayComponents(false)
    });
    const msg = await interaction.fetchReply();

    gw.messageId = msg.id;
    await saveGiveaway(gw);
  }
};
