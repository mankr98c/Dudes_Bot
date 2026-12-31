const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const db = require('../db');
const { getBalance, addCoins } = require('../utils/economyHelper');

const TICKERS = {
  VALO: { name: 'Valorant Index', emoji: '🎯', base: 120 },
  APEX: { name: 'Apex Outlands', emoji: '🪂', base: 95 },
  GNSN: { name: 'HoYo Primogem', emoji: '✨', base: 140 },
  FRTN: { name: 'Victory V-Bucks', emoji: '🏆', base: 85 },
  DUDE: { name: 'THE DUDEs Corp', emoji: '⚡', base: 110 }
};

async function ensureStocks(guildId) {
  if (!db.isDBReady()) return [];
  const res = await db.query('SELECT * FROM stock_prices WHERE guild_id = $1 ORDER BY ticker ASC', [guildId]);
  const existing = new Set(res.rows.map(r => r.ticker));
  const now = Date.now();
  for (const [ticker, meta] of Object.entries(TICKERS)) {
    if (!existing.has(ticker)) {
      await db.query(
        'INSERT INTO stock_prices (guild_id, ticker, price, prev_price, updated_at) VALUES ($1,$2,$3,$3,$4) ON CONFLICT DO NOTHING',
        [guildId, ticker, meta.base, now]
      );
    }
  }
  const finalRes = await db.query('SELECT * FROM stock_prices WHERE guild_id = $1 ORDER BY ticker ASC', [guildId]);
  return finalRes.rows;
}

async function driftStockPrices(client) {
  if (!db.isDBReady()) return;
  for (const guild of client.guilds.cache.values()) {
    const rows = await ensureStocks(guild.id);
    const now = Date.now();
    for (const row of rows) {
      const pct = (Math.random() - 0.48) * 0.22; // -10.5% to +11.5%
      const next = Math.max(25, Math.min(500, Math.round(Number(row.price) * (1 + pct))));
      await db.query(
        'UPDATE stock_prices SET prev_price = price, price = $1, updated_at = $2 WHERE guild_id = $3 AND ticker = $4',
        [next, now, guild.id, row.ticker]
      );
    }
  }
}

async function buildMarketPayload(guildId, userId) {
  const [rows, bal, holdRes] = await Promise.all([
    ensureStocks(guildId),
    getBalance(guildId, userId),
    db.query('SELECT ticker, shares FROM stock_holdings WHERE guild_id = $1 AND user_id = $2', [guildId, userId])
  ]);
  const holdMap = Object.fromEntries(holdRes.rows.map(r => [r.ticker, Number(r.shares)]));

  const lines = rows.map(r => {
    const meta = TICKERS[r.ticker] || { name: r.ticker, emoji: '📊' };
    const diff = Number(r.price) - Number(r.prev_price);
    const arrow = diff > 0 ? `🟢 +${diff}` : diff < 0 ? `🔴 ${diff}` : '⚪ 0';
    return `${meta.emoji} **$${r.ticker}** (${meta.name}) — **${r.price} 🪙** \`${arrow}\` • Owned: **${holdMap[r.ticker] || 0}**`;
  });

  const embed = new EmbedBuilder()
    .setColor(0x05FFA1)
    .setTitle('📈 NIGHT CITY STOCK EXCHANGE')
    .setDescription(`💰 **Cash:** **${Number(bal.coins || 0).toLocaleString()} 🪙**\n\n${lines.join('\n')}`)
    .setFooter({ text: 'Prices update every 30 min • Tap to buy 1 share or use /stocks buy|sell' });

  const buyRow = new ActionRowBuilder().addComponents(
    Object.keys(TICKERS).map(t =>
      new ButtonBuilder().setCustomId(`stk_buy_${t}`).setLabel(`Buy ${t}`).setStyle(ButtonStyle.Success)
    )
  );
  const sellRow = new ActionRowBuilder().addComponents(
    Object.keys(TICKERS).map(t =>
      new ButtonBuilder().setCustomId(`stk_sell_${t}`).setLabel(`Sell ${t}`).setStyle(ButtonStyle.Danger)
    )
  );
  return { embeds: [embed], components: [buyRow, sellRow] };
}

async function tradeStock(guildId, userId, action, ticker, qty = 1) {
  const rows = await ensureStocks(guildId);
  const st = rows.find(r => r.ticker === ticker);
  if (!st) return { ok: false, msg: '⚠️ Ticker not found.' };
  const totalCost = Number(st.price) * qty;

  if (action === 'buy') {
    const bal = await getBalance(guildId, userId);
    if (Number(bal.coins || 0) < totalCost) {
      return { ok: false, msg: `💸 Need **${totalCost} 🪙** for ${qty}× **$${ticker}** (you have **${Number(bal.coins || 0)} 🪙**).` };
    }
    await addCoins(guildId, userId, -totalCost);
    await db.query(
      `INSERT INTO stock_holdings (guild_id, user_id, ticker, shares) VALUES ($1,$2,$3,$4)
       ON CONFLICT (guild_id, user_id, ticker) DO UPDATE SET shares = stock_holdings.shares + EXCLUDED.shares`,
      [guildId, userId, ticker, qty]
    );
    return { ok: true, msg: `📈 Bought **${qty}× $${ticker}** for **${totalCost} 🪙**!` };
  }

  const hRes = await db.query('SELECT shares FROM stock_holdings WHERE guild_id = $1 AND user_id = $2 AND ticker = $3', [guildId, userId, ticker]);
  const owned = Number(hRes.rows[0]?.shares || 0);
  if (owned < qty) {
    return { ok: false, msg: `⚠️ You only own **${owned}** share(s) of **$${ticker}**.` };
  }
  await db.query('UPDATE stock_holdings SET shares = shares - $1 WHERE guild_id = $2 AND user_id = $3 AND ticker = $4', [qty, guildId, userId, ticker]);
  await addCoins(guildId, userId, totalCost);
  return { ok: true, msg: `💰 Sold **${qty}× $${ticker}** for **+${totalCost} 🪙**!` };
}

async function handleStockButton(interaction) {
  if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Stocks require PostgreSQL.', flags: MessageFlags.Ephemeral });
  const [, action, ticker] = interaction.customId.split('_');
  const res = await tradeStock(interaction.guildId, interaction.user.id, action, ticker, 1);
  const payload = await buildMarketPayload(interaction.guildId, interaction.user.id);
  await interaction.update(payload);
  return interaction.followUp({ content: res.msg, flags: MessageFlags.Ephemeral });
}

module.exports = {
  driftStockPrices,
  handleStockButton,
  data: new SlashCommandBuilder()
    .setName('stocks')
    .setDescription('Fake Night City server-coin stock market ($VALO, $APEX, $GNSN, $FRTN, $DUDE)')
    .addSubcommand(sub => sub.setName('market').setDescription('Open the live interactive Stock Market'))
    .addSubcommand(sub =>
      sub.setName('buy').setDescription('Buy shares of a stock')
        .addStringOption(o => o.setName('ticker').setDescription('Stock ticker').setRequired(true).addChoices(...Object.keys(TICKERS).map(t => ({ name: `$${t}`, value: t }))))
        .addIntegerOption(o => o.setName('qty').setDescription('Shares (default 1)').setMinValue(1).setMaxValue(20).setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('sell').setDescription('Sell shares of a stock')
        .addStringOption(o => o.setName('ticker').setDescription('Stock ticker').setRequired(true).addChoices(...Object.keys(TICKERS).map(t => ({ name: `$${t}`, value: t }))))
        .addIntegerOption(o => o.setName('qty').setDescription('Shares (default 1)').setMinValue(1).setMaxValue(20).setRequired(false))
    )
    .addSubcommand(sub => sub.setName('portfolio').setDescription('Check your holdings & total stock value')),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Stocks require PostgreSQL.', flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    const { guildId, user } = interaction;

    if (sub === 'market' || sub === 'portfolio') {
      const payload = await buildMarketPayload(guildId, user.id);
      return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    }
    const res = await tradeStock(guildId, user.id, sub, interaction.options.getString('ticker'), interaction.options.getInteger('qty') || 1);
    return interaction.reply({ content: res.msg, flags: MessageFlags.Ephemeral });
  }
};
