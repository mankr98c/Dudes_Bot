const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const db = require('../db');

function synergyFromMins(mins) {
  const hrs = mins / 60;
  if (hrs >= 50) return { lvl: 5, label: 'Legendary Cyber-Duo', icon: '👑' };
  if (hrs >= 25) return { lvl: 4, label: 'Night City Icons', icon: '💎' };
  if (hrs >= 10) return { lvl: 3, label: 'Ranked Soulmates', icon: '🔥' };
  if (hrs >= 3) return { lvl: 2, label: 'Queue Regulars', icon: '⚡' };
  return { lvl: 1, label: 'Fresh Link', icon: '🤝' };
}

async function handleDuoButton(interaction) {
  const [, action, fromId, toId] = interaction.customId.split('_');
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
  return interaction.update({
    content: `🤝 **Duo Linked!** <@${fromId}> & <@${toId}> are now official squad partners! Hang out in the same VC to level up your Synergy.`,
    components: []
  });
}

module.exports = {
  handleDuoButton,
  data: new SlashCommandBuilder()
    .setName('duo')
    .setDescription('Pair up with your favorite duo partner & track shared VC synergy!')
    .addSubcommand(sub =>
      sub.setName('pair').setDescription('Invite a member to be your official duo')
        .addUserOption(o => o.setName('partner').setDescription('Member to invite').setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName('view').setDescription('View your or someone’s duo synergy card')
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
    const res = await db.query('SELECT * FROM user_duos WHERE guild_id = $1 AND user_id = $2', [guildId, target.id]);
    const duo = res.rows[0];
    if (!duo) {
      return interaction.reply({ content: `${target.username} doesn't have a duo yet! Try \`/duo pair\`.`, flags: MessageFlags.Ephemeral });
    }
    const mins = Number(duo.shared_minutes || 0);
    const syn = synergyFromMins(mins);
    const embed = new EmbedBuilder()
      .setColor(0xFF0090)
      .setTitle(`${syn.icon} Duo Synergy — Lv. ${syn.lvl}`)
      .setDescription(
        `**<@${target.id}> × <@${duo.partner_id}>**\n` +
        `Rank: **${syn.label}**\n\n` +
        `🎙️ Shared VC Time: **${(mins / 60).toFixed(1)} hrs** (${mins} min)\n` +
        `📅 Paired: <t:${Math.floor(Number(duo.paired_at) / 1000)}:R>`
      )
      .setFooter({ text: 'Sit in the same voice room together to gain Synergy!' });
    return interaction.reply({ embeds: [embed] });
  }
};
