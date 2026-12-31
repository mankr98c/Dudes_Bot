const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  MessageFlags
} = require('discord.js');
const db = require('../db');
const { getBalance, addCoins } = require('../utils/economyHelper');

function buildPredEmbed(p) {
  const bets = typeof p.bets === 'object' && p.bets ? p.bets : JSON.parse(p.bets || '{}');
  const vals = Object.values(bets);
  const aCount = vals.filter(v => v === 'A').length;
  const bCount = vals.filter(v => v === 'B').length;
  const total = aCount + bCount;
  const pool = total * Number(p.stake);
  const aPct = total ? Math.round((aCount / total) * 100) : 0;
  const bPct = total ? 100 - aPct : 0;
  const bar = (pct) => {
    const f = Math.round((pct / 100) * 10);
    return '█'.repeat(f) + '░'.repeat(10 - f);
  };

  const title = p.status === 'resolved'
    ? `🏆 Prediction Resolved (#${p.id})`
    : p.status === 'cancelled'
      ? `🚫 Prediction Cancelled (#${p.id})`
      : `🔮 Prediction #${p.id} — Stake: ${p.stake} 🪙`;

  const footer = p.status === 'resolved'
    ? `Winner: Option ${p.winner} • Total Pool: ${pool.toLocaleString()} 🪙`
    : `Total Pool: ${pool.toLocaleString()} 🪙 • Host resolves with /predict resolve id:${p.id}`;

  return new EmbedBuilder()
    .setColor(p.status === 'resolved' ? 0x22C55E : p.status === 'cancelled' ? 0x64748B : 0xF59E0B)
    .setTitle(title)
    .setDescription(
      `**${p.question}**\n\n` +
      `🅰️ **${p.option_a}**${p.winner === 'A' ? ' ✅' : ''}\n\`${bar(aPct)}\` ${aCount} bet(s) (${aPct}%)\n\n` +
      `🅱️ **${p.option_b}**${p.winner === 'B' ? ' ✅' : ''}\n\`${bar(bPct)}\` ${bCount} bet(s) (${bPct}%)`
    )
    .setFooter({ text: footer })
    .setTimestamp();
}

function buildPredButtons(p) {
  const closed = p.status !== 'open';
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`pred_${p.id}_A`).setLabel(`Bet A (${p.stake} 🪙)`).setStyle(ButtonStyle.Primary).setDisabled(closed),
      new ButtonBuilder().setCustomId(`pred_${p.id}_B`).setLabel(`Bet B (${p.stake} 🪙)`).setStyle(ButtonStyle.Danger).setDisabled(closed)
    )
  ];
}

async function handlePredictButton(interaction) {
  if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Predictions require PostgreSQL.', flags: MessageFlags.Ephemeral });
  const [, idStr, side] = interaction.customId.split('_');
  const id = Number(idStr);
  const res = await db.query('SELECT * FROM predictions WHERE id = $1', [id]);
  const p = res.rows[0];
  if (!p || p.status !== 'open') {
    return interaction.reply({ content: '⌛ This prediction is already closed!', flags: MessageFlags.Ephemeral });
  }
  const bets = typeof p.bets === 'object' && p.bets ? p.bets : JSON.parse(p.bets || '{}');
  if (bets[interaction.user.id]) {
    return interaction.reply({ content: `✅ You already bet **${p.stake} 🪙** on Option **${bets[interaction.user.id]}**!`, flags: MessageFlags.Ephemeral });
  }
  const bal = await getBalance(interaction.guildId, interaction.user.id);
  if (Number(bal.coins || 0) < Number(p.stake)) {
    return interaction.reply({ content: `💸 You need **${p.stake} 🪙** to bet (you have **${Number(bal.coins || 0)} 🪙**).`, flags: MessageFlags.Ephemeral });
  }

  await addCoins(interaction.guildId, interaction.user.id, -Number(p.stake));
  bets[interaction.user.id] = side;
  await db.query('UPDATE predictions SET bets = $1 WHERE id = $2', [JSON.stringify(bets), id]);
  p.bets = bets;

  await interaction.update({ embeds: [buildPredEmbed(p)], components: buildPredButtons(p) });
  return interaction.followUp({
    content: `🎲 Placed **${p.stake} 🪙** on **${side === 'A' ? p.option_a : p.option_b}**!`,
    flags: MessageFlags.Ephemeral
  });
}

module.exports = {
  handlePredictButton,
  data: new SlashCommandBuilder()
    .setName('predict')
    .setDescription('Server-coin prediction bets (no real money)')
    .addSubcommand(sub =>
      sub
        .setName('create')
        .setDescription('Start a new A vs B prediction bet')
        .addStringOption(o => o.setName('question').setDescription('What are we predicting?').setRequired(true))
        .addStringOption(o => o.setName('option_a').setDescription('Option A').setRequired(true))
        .addStringOption(o => o.setName('option_b').setDescription('Option B').setRequired(true))
        .addIntegerOption(o => o.setName('stake').setDescription('Coins per bet (default: 50)').setMinValue(10).setMaxValue(1000).setRequired(false))
    )
    .addSubcommand(sub =>
      sub
        .setName('resolve')
        .setDescription('Resolve a prediction and pay out winners')
        .addIntegerOption(o => o.setName('id').setDescription('Prediction ID').setRequired(true))
        .addStringOption(o =>
          o.setName('winner').setDescription('Winning option').setRequired(true)
            .addChoices({ name: 'Option A', value: 'A' }, { name: 'Option B', value: 'B' })
        )
    )
    .addSubcommand(sub =>
      sub
        .setName('cancel')
        .setDescription('Cancel a prediction and refund all bets')
        .addIntegerOption(o => o.setName('id').setDescription('Prediction ID').setRequired(true))
    ),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Predictions require PostgreSQL.', flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();

    if (sub === 'create') {
      const question = interaction.options.getString('question').slice(0, 180);
      const optionA = interaction.options.getString('option_a').slice(0, 60);
      const optionB = interaction.options.getString('option_b').slice(0, 60);
      const stake = interaction.options.getInteger('stake') || 50;

      const ins = await db.query(
        `INSERT INTO predictions (channel_id, guild_id, author_id, question, option_a, option_b, stake, bets, status, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'{}'::jsonb,'open',$8) RETURNING *`,
        [interaction.channelId, interaction.guildId, interaction.user.id, question, optionA, optionB, stake, Date.now()]
      );
      const p = ins.rows[0];
      await interaction.reply({ embeds: [buildPredEmbed(p)], components: buildPredButtons(p) });
      const msg = await interaction.fetchReply();
      await db.query('UPDATE predictions SET message_id = $1 WHERE id = $2', [msg.id, p.id]);
      return;
    }

    const id = interaction.options.getInteger('id');
    const res = await db.query('SELECT * FROM predictions WHERE id = $1 AND guild_id = $2', [id, interaction.guildId]);
    const p = res.rows[0];
    if (!p || p.status !== 'open') {
      return interaction.reply({ content: `⚠️ Open prediction **#${id}** not found.`, flags: MessageFlags.Ephemeral });
    }
    const isStaff = interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages);
    if (p.author_id !== interaction.user.id && !isStaff) {
      return interaction.reply({ content: '⚠️ Only the prediction host or staff can resolve/cancel it.', flags: MessageFlags.Ephemeral });
    }

    const bets = typeof p.bets === 'object' && p.bets ? p.bets : JSON.parse(p.bets || '{}');
    const entries = Object.entries(bets);

    if (sub === 'cancel') {
      await db.query(`UPDATE predictions SET status = 'cancelled' WHERE id = $1`, [id]);
      for (const [uid] of entries) await addCoins(interaction.guildId, uid, Number(p.stake));
      p.status = 'cancelled';
      const ch = await interaction.guild.channels.fetch(p.channel_id).catch(() => null);
      const msg = ch && p.message_id ? await ch.messages.fetch(p.message_id).catch(() => null) : null;
      if (msg) await msg.edit({ embeds: [buildPredEmbed(p)], components: buildPredButtons(p) }).catch(() => {});
      return interaction.reply({ content: `🚫 Prediction **#${id}** cancelled and **${entries.length}** bet(s) refunded.` });
    }

    const winner = interaction.options.getString('winner');
    const winners = entries.filter(([, side]) => side === winner).map(([uid]) => uid);
    const totalPool = entries.length * Number(p.stake);
    const payout = winners.length > 0 ? Math.floor(totalPool / winners.length) : 0;

    await db.query(`UPDATE predictions SET status = 'resolved', winner = $1 WHERE id = $2`, [winner, id]);
    if (winners.length > 0) {
      for (const uid of winners) await addCoins(interaction.guildId, uid, payout);
    } else {
      for (const [uid] of entries) await addCoins(interaction.guildId, uid, Number(p.stake));
    }

    p.status = 'resolved';
    p.winner = winner;
    const ch = await interaction.guild.channels.fetch(p.channel_id).catch(() => null);
    const msg = ch && p.message_id ? await ch.messages.fetch(p.message_id).catch(() => null) : null;
    if (msg) await msg.edit({ embeds: [buildPredEmbed(p)], components: buildPredButtons(p) }).catch(() => {});

    return interaction.reply({
      content: winners.length > 0
        ? `🏆 **Prediction #${id} resolved!** Winner: **${winner === 'A' ? p.option_a : p.option_b}**.\nPaid **+${payout} 🪙** each to: ${winners.map(u => `<@${u}>`).join(', ')}`
        : `⌛ **Prediction #${id} resolved** with zero bets on Option **${winner}** — all stakes refunded!`
    });
  }
};
