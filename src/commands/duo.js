const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const db = require('../db');

const highFiveCooldowns = new Map();

function synergyFromMins(mins) {
  const hrs = mins / 60;
  if (hrs >= 50) return { lvl: 5, label: 'Legendary Cyber-Duo', icon: '👑' };
  if (hrs >= 25) return { lvl: 4, label: 'Night City Icons', icon: '💎' };
  if (hrs >= 10) return { lvl: 3, label: 'Ranked Soulmates', icon: '🔥' };
  if (hrs >= 3) return { lvl: 2, label: 'Queue Regulars', icon: '⚡' };
  return { lvl: 1, label: 'Fresh Link', icon: '🤝' };
}

async function buildDuoCardPayload(guildId, targetId, isOwnerView = false) {
  const res = await db.query('SELECT * FROM user_duos WHERE guild_id = $1 AND user_id = $2', [guildId, targetId]);
  const duo = res.rows[0];
  if (!duo) return null;

  const mins = Number(duo.shared_minutes || 0);
  const syn = synergyFromMins(mins);
  const embed = new EmbedBuilder()
    .setColor(0xFF0090)
    .setTitle(`${syn.icon} Duo Synergy — Lv. ${syn.lvl}`)
    .setDescription(
      `**<@${targetId}> × <@${duo.partner_id}>**\n` +
      `Rank: **${syn.label}**\n\n` +
      `🎙️ Shared VC Time: **${(mins / 60).toFixed(1)} hrs** (${mins} min)\n` +
      `📅 Paired: <t:${Math.floor(Number(duo.paired_at) / 1000)}:R>`
    )
    .setFooter({ text: 'Sit in the same voice room together to level up Synergy!' });

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`duo_refresh_${targetId}`).setLabel('Refresh').setEmoji('🔄').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`duo_highfive_${targetId}`).setLabel('High-Five').setEmoji('🙌').setStyle(ButtonStyle.Success)
  );
  if (isOwnerView) {
    row.addComponents(
      new ButtonBuilder().setCustomId(`duo_unlink_${targetId}`).setLabel('Unlink').setEmoji('💔').setStyle(ButtonStyle.Danger)
    );
  }
  return { embeds: [embed], components: [row], duo };
}

async function handleDuoButton(interaction) {
  const parts = interaction.customId.split('_');
  const action = parts[1];

  if (action === 'accept' || action === 'decline') {
    const [, , fromId, toId] = parts;
    if (interaction.user.id !== toId) {
      return interaction.reply({ content: '⚠️ Only the invited duo partner can respond!', flags: MessageFlags.Ephemeral });
    }
    if (action === 'decline') {
      return interaction.update({ content: `❌ <@${toId}> declined the duo link.`, components: [] });
    }
    const now = Date.now();
    await db.query(
      `INSERT INTO user_duos (guild_id, user_id, partner_id, shared_minutes, paired_at)
       VALUES ($1,$2,$3,0,$4)
       ON CONFLICT (guild_id, user_id) DO UPDATE SET partner_id = EXCLUDED.partner_id, shared_minutes = 0, paired_at = EXCLUDED.paired_at`,
      [interaction.guildId, fromId, toId, now]
    );
    await db.query(
      `INSERT INTO user_duos (guild_id, user_id, partner_id, shared_minutes, paired_at)
       VALUES ($1,$2,$3,0,$4)
       ON CONFLICT (guild_id, user_id) DO UPDATE SET partner_id = EXCLUDED.partner_id, shared_minutes = 0, paired_at = EXCLUDED.paired_at`,
      [interaction.guildId, toId, fromId, now]
    );
    const payload = await buildDuoCardPayload(interaction.guildId, fromId, false);
    return interaction.update({
      content: `🤝 **Duo Linked!** <@${fromId}> & <@${toId}> are now official squad partners!`,
      embeds: payload.embeds,
      components: payload.components
    });
  }

  const targetId = parts[2];
  if (action === 'refresh') {
    const payload = await buildDuoCardPayload(interaction.guildId, targetId, interaction.user.id === targetId);
    if (!payload) return interaction.reply({ content: '💔 This duo is no longer linked.', flags: MessageFlags.Ephemeral });
    return interaction.update({ embeds: payload.embeds, components: payload.components });
  }

  if (action === 'highfive') {
    const res = await db.query('SELECT partner_id FROM user_duos WHERE guild_id = $1 AND user_id = $2', [interaction.guildId, interaction.user.id]);
    const myPartner = res.rows[0]?.partner_id;
    if (!myPartner) return interaction.reply({ content: 'Pair up first with `/duo pair` to send high-fives!', flags: MessageFlags.Ephemeral });
    const key = `${interaction.guildId}:${interaction.user.id}`;
    const last = highFiveCooldowns.get(key) || 0;
    if (Date.now() - last < 30 * 60 * 1000) {
      return interaction.reply({ content: `⏳ High-five on cooldown — try again <t:${Math.floor((last + 30 * 60 * 1000) / 1000)}:R>.`, flags: MessageFlags.Ephemeral });
    }
    highFiveCooldowns.set(key, Date.now());
    return interaction.reply({
      content: `🙌 **${interaction.user.username}** sent a cyber high-five to their duo <@${myPartner}>! GG squad!`,
      allowedMentions: { users: [myPartner] }
    });
  }

  if (action === 'unlink') {
    if (interaction.user.id !== targetId) {
      return interaction.reply({ content: '⚠️ Only the duo owner can unlink.', flags: MessageFlags.Ephemeral });
    }
    const cur = await db.query('SELECT partner_id FROM user_duos WHERE guild_id = $1 AND user_id = $2', [interaction.guildId, targetId]);
    if (!cur.rows[0]) return interaction.reply({ content: 'Already unlinked.', flags: MessageFlags.Ephemeral });
    const pId = cur.rows[0].partner_id;
    await db.query('DELETE FROM user_duos WHERE guild_id = $1 AND user_id IN ($2, $3)', [interaction.guildId, targetId, pId]);
    return interaction.update({ content: `💔 Unlinked duo between <@${targetId}> & <@${pId}>.`, embeds: [], components: [] });
  }
}

module.exports = {
  buildDuoCardPayload,
  handleDuoButton,
  data: new SlashCommandBuilder()
    .setName('duo')
    .setDescription('Interactive duo partner pairing & shared VC synergy!')
    .addSubcommand(sub =>
      sub.setName('pair').setDescription('Invite a member to be your official duo')
        .addUserOption(o => o.setName('partner').setDescription('Member to invite').setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName('view').setDescription('View your or someone’s interactive duo synergy card')
        .addUserOption(o => o.setName('user').setDescription('Member to check').setRequired(false))
    )
    .addSubcommand(sub => sub.setName('break').setDescription('Unlink your current duo partner')),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Duo tracking requires PostgreSQL.', flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    const { guildId, user } = interaction;

    if (sub === 'pair') {
      const partner = interaction.options.getUser('partner');
      if (partner.id === user.id || partner.bot) {
        return interaction.reply({ content: '⚠️ Pick another human teammate!', flags: MessageFlags.Ephemeral });
      }
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`duo_accept_${user.id}_${partner.id}`).setLabel('Accept Duo').setEmoji('🤝').setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`duo_decline_${user.id}_${partner.id}`).setLabel('Decline').setStyle(ButtonStyle.Secondary)
      );
      return interaction.reply({
        content: `⚡ <@${partner.id}>, <@${user.id}> wants to link up as your official **THE DUDEs Duo**!`,
        components: [row],
        allowedMentions: { users: [partner.id] }
      });
    }

    if (sub === 'break') {
      const cur = await db.query('SELECT partner_id FROM user_duos WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
      if (!cur.rows[0]) return interaction.reply({ content: 'You are not currently paired with anyone.', flags: MessageFlags.Ephemeral });
      const pId = cur.rows[0].partner_id;
      await db.query('DELETE FROM user_duos WHERE guild_id = $1 AND user_id IN ($2, $3)', [guildId, user.id, pId]);
      return interaction.reply({ content: `💔 Unlinked your duo with <@${pId}>.`, flags: MessageFlags.Ephemeral });
    }

    const target = interaction.options.getUser('user') || user;
    const payload = await buildDuoCardPayload(guildId, target.id, target.id === user.id);
    if (!payload) {
      return interaction.reply({ content: `${target.username} doesn't have a duo yet! Try \`/duo pair\`.`, flags: MessageFlags.Ephemeral });
    }
    return interaction.reply({ embeds: payload.embeds, components: payload.components });
  }
};
