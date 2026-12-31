const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const { addCoins } = require('../utils/economyHelper');
const { awardXP } = require('../utils/xp');
const { resolveChannel } = require('../utils/settings');

const BOSSES = [
  'Radiant Smurf',
  'Third-Party Wraith',
  'Ruin Guard Alpha',
  'Storm Circle Camper',
  'Final Boss Paimon'
];

const msgCounters = new Map();
const lastDropAt = new Map();
const activeDrops = new Map();

const MSG_THRESHOLD = 12;
const COOLDOWN_MS = 2 * 60 * 60 * 1000;

async function spawnDrop(channel, forcedType = null) {
  const id = String(Date.now()) + Math.floor(Math.random() * 1000);
  const type = forcedType || (Math.random() < 0.55 ? 'crate' : 'boss');

  if (type === 'crate') {
    const drop = { id, type: 'crate', max: 3, claims: [], done: false };
    activeDrops.set(id, drop);
    const embed = new EmbedBuilder()
      .setColor(0xF59E0B)
      .setTitle('📦 Surprise Supply Drop!')
      .setDescription('First **3 players** to click **Claim Loot** grab **+80 🪙 & +30 XP**!')
      .setFooter({ text: 'Claimed: 0/3 • Expires in 60s' });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`drop_claim_${id}`).setLabel('Claim Loot (0/3)').setEmoji('📦').setStyle(ButtonStyle.Success)
    );
    const sent = await channel.send({ embeds: [embed], components: [row] }).catch(() => null);
    if (!sent) { activeDrops.delete(id); return null; }
    setTimeout(async () => {
      const cur = activeDrops.get(id);
      if (!cur || cur.done) return;
      cur.done = true;
      activeDrops.delete(id);
      await sent.edit({
        embeds: [embed.setColor(0x64748B).setTitle('📦 Supply Drop Expired').setDescription(cur.claims.length ? `Claimed by: ${cur.claims.map(u => `<@${u}>`).join(', ')}` : 'Nobody claimed it in time!')],
        components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`drop_done_${id}`).setLabel('Expired').setStyle(ButtonStyle.Secondary).setDisabled(true))]
      }).catch(() => {});
    }, 60 * 1000);
    return sent;
  }

  const bossName = BOSSES[Math.floor(Math.random() * BOSSES.length)];
  const drop = { id, type: 'boss', bossName, hp: 3, maxHp: 3, attackers: [], done: false };
  activeDrops.set(id, drop);
  const embed = new EmbedBuilder()
    .setColor(0xEF4444)
    .setTitle(`⚔️ Wild Boss Appeared: ${bossName}!`)
    .setDescription('**3 squad members** need to tap **Attack** within 60s to defeat it!\nReward: **+100 🪙 & +45 XP** each!')
    .setFooter({ text: 'HP: 3/3' });
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`drop_hit_${id}`).setLabel('Attack! (3 HP left)').setEmoji('⚔️').setStyle(ButtonStyle.Danger)
  );
  const sent = await channel.send({ embeds: [embed], components: [row] }).catch(() => null);
  if (!sent) { activeDrops.delete(id); return null; }
  setTimeout(async () => {
    const cur = activeDrops.get(id);
    if (!cur || cur.done) return;
    cur.done = true;
    activeDrops.delete(id);
    await sent.edit({
      embeds: [embed.setColor(0x64748B).setTitle(`💨 ${bossName} Escaped!`).setDescription('Not enough squad members attacked in time.')],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`drop_done_${id}`).setLabel('Escaped').setStyle(ButtonStyle.Secondary).setDisabled(true))]
    }).catch(() => {});
  }, 60 * 1000);
  return sent;
}

async function maybeTriggerDrop(message) {
  const { guild, channel } = message;
  if (!guild || !channel?.isTextBased()) return;
  const general = await resolveChannel(guild, 'daily_checkin_channel_id', ['general']);
  if (!general || channel.id !== general.id) return;

  const count = (msgCounters.get(guild.id) || 0) + 1;
  msgCounters.set(guild.id, count);
  const last = lastDropAt.get(guild.id) || 0;
  if (count < MSG_THRESHOLD || Date.now() - last < COOLDOWN_MS) return;

  msgCounters.set(guild.id, 0);
  lastDropAt.set(guild.id, Date.now());
  await spawnDrop(channel);
}

async function handleDropButton(interaction) {
  const [, action, id] = interaction.customId.split('_');
  const drop = activeDrops.get(id);
  if (!drop || drop.done) {
    return interaction.reply({ content: '⌛ This drop has already ended!', flags: MessageFlags.Ephemeral });
  }

  if (action === 'claim' && drop.type === 'crate') {
    if (drop.claims.includes(interaction.user.id)) {
      return interaction.reply({ content: '📦 You already claimed this supply drop!', flags: MessageFlags.Ephemeral });
    }
    drop.claims.push(interaction.user.id);
    await addCoins(interaction.guildId, interaction.user.id, 80);
    await awardXP(interaction.guild, interaction.member, 30);

    const finished = drop.claims.length >= drop.max;
    if (finished) { drop.done = true; activeDrops.delete(id); }
    const embed = new EmbedBuilder()
      .setColor(finished ? 0x22C55E : 0xF59E0B)
      .setTitle(finished ? '📦 Supply Drop Looted!' : '📦 Surprise Supply Drop!')
      .setDescription(
        (finished ? 'All loot claimed! **+80 🪙 & +30 XP** each:\n' : 'First **3 players** grab **+80 🪙 & +30 XP**!\nClaimed: ') +
        drop.claims.map(u => `<@${u}>`).join(', ')
      )
      .setFooter({ text: `Claimed: ${drop.claims.length}/${drop.max}` });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(finished ? `drop_done_${id}` : `drop_claim_${id}`)
        .setLabel(finished ? 'Fully Claimed' : `Claim Loot (${drop.claims.length}/${drop.max})`)
        .setEmoji('📦')
        .setStyle(finished ? ButtonStyle.Secondary : ButtonStyle.Success)
        .setDisabled(finished)
    );
    return interaction.update({ embeds: [embed], components: [row] });
  }

  if (action === 'hit' && drop.type === 'boss') {
    if (drop.attackers.includes(interaction.user.id)) {
      return interaction.reply({ content: '⚔️ You already struck the boss — wait for a teammate!', flags: MessageFlags.Ephemeral });
    }
    drop.attackers.push(interaction.user.id);
    drop.hp = Math.max(0, drop.maxHp - drop.attackers.length);
    const defeated = drop.hp <= 0;

    if (defeated) {
      drop.done = true;
      activeDrops.delete(id);
      for (const uid of drop.attackers) {
        await addCoins(interaction.guildId, uid, 100);
        const m = await interaction.guild.members.fetch(uid).catch(() => null);
        if (m) await awardXP(interaction.guild, m, 45);
      }
    }

    const embed = new EmbedBuilder()
      .setColor(defeated ? 0x22C55E : 0xEF4444)
      .setTitle(defeated ? `🏆 ${drop.bossName} Defeated!` : `⚔️ Wild Boss Appeared: ${drop.bossName}!`)
      .setDescription(
        defeated
          ? `GG! Squad dealt the final blow — **+100 🪙 & +45 XP** each:\n${drop.attackers.map(u => `<@${u}>`).join(', ')}`
          : `**${drop.hp}** hit(s) left! Hit by: ${drop.attackers.map(u => `<@${u}>`).join(', ')}`
      )
      .setFooter({ text: `HP: ${drop.hp}/${drop.maxHp}` });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(defeated ? `drop_done_${id}` : `drop_hit_${id}`)
        .setLabel(defeated ? 'Defeated!' : `Attack! (${drop.hp} HP left)`)
        .setEmoji(defeated ? '🏆' : '⚔️')
        .setStyle(defeated ? ButtonStyle.Secondary : ButtonStyle.Danger)
        .setDisabled(defeated)
    );
    return interaction.update({ embeds: [embed], components: [row] });
  }
}

module.exports = { spawnDrop, maybeTriggerDrop, handleDropButton };
