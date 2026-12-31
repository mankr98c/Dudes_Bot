const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../db');
const { getBalance, addCoins } = require('../utils/economyHelper');

const POOL = {
  5: ['Radiant One-Tap Crown', 'Archon of THE DUDEs', 'Predator Drop Captain', 'Zero-Build Mythic', 'SS-Rank Hunter'],
  4: ['Vandal Ace Sticker', 'Wingman Headshot Badge', 'Primogem Stash', 'Victory Umbrella', 'Clutch Teammate Medal', 'Late-Night Anime Pass'],
  3: ['Iron Smurf Spray', 'Mozambique Here', 'Sweet Madame', 'Shield Potion', 'Instant Ramen Cup', 'AFK Excuse Card', 'Broken Mic Warning', 'Low-Battery Phone']
};

const REFUND = { 5: 150, 4: 60, 3: 25 };

function rollRarity(pity4, pity5) {
  if (pity5 + 1 >= 20) return 5;
  if (pity4 + 1 >= 5) return 4;
  const r = Math.random();
  if (r < 0.06) return 5;
  if (r < 0.26) return 4;
  return 3;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('gacha')
    .setDescription('Pull collectible THE DUDEs cards with server coins & pity!')
    .addSubcommand(sub =>
      sub
        .setName('pull')
        .setDescription('Pull 1 card (100 coins) or 5 cards (450 coins)')
        .addIntegerOption(o =>
          o.setName('count').setDescription('Number of pulls').setRequired(false)
            .addChoices({ name: '1× Pull (100 🪙)', value: 1 }, { name: '5× Pull (450 🪙)', value: 5 })
        )
    )
    .addSubcommand(sub =>
      sub
        .setName('inventory')
        .setDescription('View your collected cards & pity counter')
        .addUserOption(o => o.setName('user').setDescription('Member to view').setRequired(false))
    ),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Gacha requires PostgreSQL.', flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    const { guildId, user } = interaction;

    if (sub === 'inventory') {
      const target = interaction.options.getUser('user') || user;
      const [invRes, pityRes] = await Promise.all([
        db.query('SELECT item_name, rarity, count FROM gacha_inventory WHERE guild_id = $1 AND user_id = $2 ORDER BY rarity DESC, item_name ASC', [guildId, target.id]),
        db.query('SELECT pity_4, pity_5, pulls FROM gacha_pity WHERE guild_id = $1 AND user_id = $2', [guildId, target.id])
      ]);
      const p = pityRes.rows[0] || { pity_4: 0, pity_5: 0, pulls: 0 };
      const lines = invRes.rows.map(r => `${'⭐'.repeat(r.rarity)} **${r.item_name}** ×${r.count}`);
      const embed = new EmbedBuilder()
        .setColor(0xA855F7)
        .setTitle(`🃏 ${target.username}'s Gacha Collection`)
        .setDescription(lines.length ? lines.join('\n').slice(0, 3900) : '*No cards yet — try `/gacha pull`!*')
        .setFooter({ text: `Pulls: ${p.pulls} • 4★ Pity: ${p.pity_4}/5 • 5★ Pity: ${p.pity_5}/20` });
      return interaction.reply({ embeds: [embed] });
    }

    const count = interaction.options.getInteger('count') || 1;
    const cost = count === 5 ? 450 : 100;
    const bal = await getBalance(guildId, user.id);
    if (Number(bal.coins || 0) < cost) {
      return interaction.reply({
        content: `💸 Need **${cost} 🪙** for ${count}× pull (you have **${Number(bal.coins || 0)} 🪙**).`,
        flags: MessageFlags.Ephemeral
      });
    }

    await addCoins(guildId, user.id, -cost);
    const pRes = await db.query('SELECT pity_4, pity_5, pulls FROM gacha_pity WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
    let pity4 = Number(pRes.rows[0]?.pity_4 || 0);
    let pity5 = Number(pRes.rows[0]?.pity_5 || 0);
    let totalPulls = Number(pRes.rows[0]?.pulls || 0);

    const results = [];
    let stardustRefund = 0;

    for (let i = 0; i < count; i++) {
      const rarity = rollRarity(pity4, pity5);
      const list = POOL[rarity];
      const item = list[Math.floor(Math.random() * list.length)];

      totalPulls++;
      if (rarity === 5) { pity5 = 0; pity4 = 0; }
      else if (rarity === 4) { pity4 = 0; pity5++; }
      else { pity4++; pity5++; }

      const up = await db.query(
        `INSERT INTO gacha_inventory (guild_id, user_id, item_name, rarity, count)
         VALUES ($1,$2,$3,$4,1)
         ON CONFLICT (guild_id, user_id, item_name)
         DO UPDATE SET count = gacha_inventory.count + 1
         RETURNING count`,
        [guildId, user.id, item, rarity]
      );
      const isDup = Number(up.rows[0]?.count || 1) > 1;
      if (isDup) stardustRefund += REFUND[rarity];
      results.push({ rarity, item, isDup });
    }

    if (stardustRefund > 0) await addCoins(guildId, user.id, stardustRefund);
    await db.query(
      `INSERT INTO gacha_pity (guild_id, user_id, pity_4, pity_5, pulls)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (guild_id, user_id)
       DO UPDATE SET pity_4 = EXCLUDED.pity_4, pity_5 = EXCLUDED.pity_5, pulls = EXCLUDED.pulls`,
      [guildId, user.id, pity4, pity5, totalPulls]
    );

    const best = Math.max(...results.map(r => r.rarity));
    const lines = results.map(r =>
      `${r.rarity === 5 ? '🌟' : r.rarity === 4 ? '💜' : '🔹'} ${'⭐'.repeat(r.rarity)} **${r.item}**${r.isDup ? ` *(dup +${REFUND[r.rarity]} 🪙)*` : ' *(NEW!)*'}`
    );

    const embed = new EmbedBuilder()
      .setColor(best === 5 ? 0xF59E0B : best === 4 ? 0xA855F7 : 0x38BDF8)
      .setTitle(`✨ ${user.username}'s ${count}× Wish Results`)
      .setDescription(lines.join('\n') + (stardustRefund ? `\n\n♻️ Duplicate refund: **+${stardustRefund} 🪙**` : ''))
      .setFooter({ text: `4★ Pity: ${pity4}/5 • 5★ Pity: ${pity5}/20 • Total Pulls: ${totalPulls}` });

    return interaction.reply({ embeds: [embed] });
  }
};
