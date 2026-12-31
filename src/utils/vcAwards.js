const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const { addCoins } = require('./economyHelper');

const activeAwards = new Map(); // id -> { votes: { carry: {}, funny: {}, throw: {} }, members: [] }

function buildVcAwardsComponents(id, squadIds) {
  activeAwards.set(id, { votes: {}, squadIds, awarded: new Set() });
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`vcaw_${id}_carry`).setLabel('Vote Carry').setEmoji('🏆').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`vcaw_${id}_funny`).setLabel('Vote Funniest').setEmoji('😂').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`vcaw_${id}_throw`).setLabel('Vote Throw').setEmoji('💀').setStyle(ButtonStyle.Danger)
    )
  ];
}

async function handleVcAwardButton(interaction) {
  const [, id, cat] = interaction.customId.split('_');
  const sess = activeAwards.get(id);
  if (!sess || sess.squadIds.length < 2) {
    return interaction.reply({ content: '⌛ This VC awards poll has expired.', flags: MessageFlags.Ephemeral });
  }
  const labels = { carry: '🏆 Carry of the Night', funny: '😂 Funniest Callout', throw: '💀 Biggest Throw' };
  const choices = sess.squadIds
    .filter(u => u !== interaction.user.id)
    .slice(0, 5);
  if (choices.length === 0) {
    return interaction.reply({ content: '😅 Need another squad member to vote for!', flags: MessageFlags.Ephemeral });
  }
  const row = new ActionRowBuilder().addComponents(
    choices.map(uid => {
      const m = interaction.guild.members.cache.get(uid);
      return new ButtonBuilder()
        .setCustomId(`vcawvote_${id}_${cat}_${uid}`)
        .setLabel((m?.displayName || 'Player').slice(0, 30))
        .setStyle(ButtonStyle.Secondary);
    })
  );
  return interaction.reply({
    content: `Pick **${labels[cat] || cat}** (+50 🪙 to the winner!):`,
    components: [row],
    flags: MessageFlags.Ephemeral
  });
}

async function handleVcAwardPick(interaction) {
  const [, id, cat, targetId] = interaction.customId.split('_');
  const sess = activeAwards.get(id);
  if (!sess) return interaction.reply({ content: '⌛ Awards poll expired.', flags: MessageFlags.Ephemeral });

  const voterKey = `${interaction.user.id}:${cat}`;
  if (sess.votes[voterKey]) {
    return interaction.reply({ content: '✅ You already voted in this category!', flags: MessageFlags.Ephemeral });
  }
  sess.votes[voterKey] = targetId;

  const rewardKey = `${cat}:${targetId}`;
  let bonusText = '';
  if (!sess.awarded.has(rewardKey)) {
    sess.awarded.add(rewardKey);
    await addCoins(interaction.guildId, targetId, 50);
    bonusText = ' (**+50 🪙** awarded!)';
  }
  const label = cat === 'carry' ? '🏆 Carry' : cat === 'funny' ? '😂 Funniest' : '💀 Throw';
  return interaction.update({
    content: `✅ Voted <@${targetId}> for **${label}**!${bonusText}`,
    components: []
  });
}

module.exports = {
  buildVcAwardsComponents,
  handleVcAwardButton,
  handleVcAwardPick
};
