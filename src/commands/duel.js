const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const { getBalance, addCoins } = require('../utils/economyHelper');

const duels = new Map();
const EMOJI = { rock: '🪨', paper: '📄', scissors: '✂️' };

function decideRPS(a, b) {
  if (a === b) return 'draw';
  if ((a === 'rock' && b === 'scissors') || (a === 'paper' && b === 'rock') || (a === 'scissors' && b === 'paper')) {
    return 'p1';
  }
  return 'p2';
}

async function handleDuelButton(interaction) {
  const [, duelId, move] = interaction.customId.split('_');
  const d = duels.get(duelId);
  if (!d) return interaction.reply({ content: '⌛ This duel already finished or expired.', flags: MessageFlags.Ephemeral });

  const uid = interaction.user.id;
  if (uid !== d.p1 && uid !== d.p2) {
    return interaction.reply({ content: '❌ Only the two duelists can pick!', flags: MessageFlags.Ephemeral });
  }
  if (d.picks[uid]) {
    return interaction.reply({ content: `You already locked in **${EMOJI[d.picks[uid]]} ${d.picks[uid]}**!`, flags: MessageFlags.Ephemeral });
  }

  d.picks[uid] = move;
  if (!d.picks[d.p1] || !d.picks[d.p2]) {
    return interaction.reply({
      content: `🔒 Locked in **${EMOJI[move]} ${move}**! Waiting for your opponent...`,
      flags: MessageFlags.Ephemeral
    });
  }

  // Both picked — resolve duel
  duels.delete(duelId);
  const m1 = d.picks[d.p1];
  const m2 = d.picks[d.p2];
  const res = decideRPS(m1, m2);

  let outcome = '';
  let color = 0xF59E0B;
  if (res === 'draw') {
    outcome = '🤝 **It\'s a draw!** No coins exchanged.';
  } else {
    const winnerId = res === 'p1' ? d.p1 : d.p2;
    const loserId = res === 'p1' ? d.p2 : d.p1;
    color = 0x22C55E;
    if (d.bet > 0) {
      await addCoins(interaction.guildId, winnerId, d.bet);
      await addCoins(interaction.guildId, loserId, -d.bet);
      outcome = `🏆 **<@${winnerId}> wins +${d.bet} 🪙!**`;
    } else {
      outcome = `🏆 **<@${winnerId}> wins!**`;
    }
  }

  const embed = new EmbedBuilder()
    .setColor(color)
    .setTitle('⚔️ RPS Duel Result')
    .setDescription(
      `<@${d.p1}>: ${EMOJI[m1]} **${m1.toUpperCase()}**\n` +
      `<@${d.p2}>: ${EMOJI[m2]} **${m2.toUpperCase()}**\n\n` +
      outcome
    );

  const disabledRow = new ActionRowBuilder().addComponents(
    ['rock', 'paper', 'scissors'].map(k =>
      new ButtonBuilder().setCustomId(`duel_done_${k}`).setLabel(k).setEmoji(EMOJI[k]).setStyle(ButtonStyle.Secondary).setDisabled(true)
    )
  );

  await interaction.reply({ content: '🎯 Both players locked in!', flags: MessageFlags.Ephemeral });
  return interaction.message.edit({ embeds: [embed], components: [disabledRow] }).catch(() => {});
}

module.exports = {
  decideRPS,
  handleDuelButton,
  data: new SlashCommandBuilder()
    .setName('duel')
    .setDescription('Challenge a friend to a secret Rock-Paper-Scissors duel (optional coin bet)')
    .addUserOption(o => o.setName('opponent').setDescription('Who do you challenge?').setRequired(true))
    .addIntegerOption(o => o.setName('bet').setDescription('Coin bet (0 for fun, max 5000)').setMinValue(0).setMaxValue(5000).setRequired(false)),

  async execute(interaction) {
    const opp = interaction.options.getUser('opponent');
    const bet = interaction.options.getInteger('bet') || 0;
    if (opp.bot || opp.id === interaction.user.id) {
      return interaction.reply({ content: '⚠️ Pick another human member to duel!', flags: MessageFlags.Ephemeral });
    }
    if (bet > 0) {
      const [b1, b2] = await Promise.all([
        getBalance(interaction.guildId, interaction.user.id),
        getBalance(interaction.guildId, opp.id)
      ]);
      if (Number(b1.coins) < bet) return interaction.reply({ content: `⚠️ You only have **${b1.coins}** 🪙.`, flags: MessageFlags.Ephemeral });
      if (Number(b2.coins) < bet) return interaction.reply({ content: `⚠️ <@${opp.id}> only has **${b2.coins}** 🪙.`, flags: MessageFlags.Ephemeral });
    }

    const duelId = String(Date.now()) + Math.floor(Math.random() * 1000);
    duels.set(duelId, { p1: interaction.user.id, p2: opp.id, bet, picks: {} });

    const embed = new EmbedBuilder()
      .setColor(0xE11D48)
      .setTitle('⚔️ Rock-Paper-Scissors Duel!')
      .setDescription(
        `<@${interaction.user.id}> challenged <@${opp.id}>${bet > 0 ? ` for **${bet} 🪙**` : ''}!\n` +
        'Both players: click your move below (choices stay secret until both lock in).'
      );

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`duel_${duelId}_rock`).setLabel('Rock').setEmoji('🪨').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`duel_${duelId}_paper`).setLabel('Paper').setEmoji('📄').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`duel_${duelId}_scissors`).setLabel('Scissors').setEmoji('✂️').setStyle(ButtonStyle.Primary)
    );

    return interaction.reply({
      content: `<@${opp.id}>, accept the duel!`,
      embeds: [embed],
      components: [row],
      allowedMentions: { users: [opp.id] }
    });
  }
};
