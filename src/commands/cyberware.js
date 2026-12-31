const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../db');
const { getBalance, addCoins } = require('../utils/economyHelper');
const { resolveChannel } = require('../utils/settings');
const { spawnDrop } = require('../services/dropEvents');

const ITEMS = {
  xp_chip: { name: '⚡ 2× XP Boost Chip (1h)', price: 250, desc: 'Doubles all chat & VC XP you earn for 60 minutes.' },
  beacon: { name: '📦 Supply Drop Beacon', price: 300, desc: 'Calls an instant Supply Drop crate inside #general!' },
  shield: { name: '🛡️ Firewall Shield', price: 200, desc: 'Blocks the next /roast aimed at you (stackable).' },
  title: { name: '🏷️ Custom Rank Title Slot', price: 350, desc: 'Unlock a custom title shown on your Cyberpunk PNG Rank card.' }
};

async function getCyberware(guildId, userId) {
  if (!db.isDBReady()) return { xp_boost_until: 0, shields: 0, custom_title: null, title_unlocked: false };
  const res = await db.query('SELECT * FROM user_cyberware WHERE guild_id = $1 AND user_id = $2', [guildId, userId]);
  return res.rows[0] || { xp_boost_until: 0, shields: 0, custom_title: null, title_unlocked: false };
}

async function consumeShield(guildId, userId) {
  if (!db.isDBReady()) return false;
  const res = await db.query(
    `UPDATE user_cyberware SET shields = shields - 1
     WHERE guild_id = $1 AND user_id = $2 AND shields > 0
     RETURNING shields`,
    [guildId, userId]
  );
  return res.rows.length > 0;
}

module.exports = {
  ITEMS,
  getCyberware,
  consumeShield,
  data: new SlashCommandBuilder()
    .setName('cyberware')
    .setDescription('Buy server perks with coins: 2× XP chips, shields, beacons & custom titles')
    .addSubcommand(sub => sub.setName('shop').setDescription('Browse all Cyberware perks'))
    .addSubcommand(sub =>
      sub.setName('buy').setDescription('Purchase a perk with server coins')
        .addStringOption(o =>
          o.setName('item').setDescription('Perk to buy').setRequired(true)
            .addChoices(
              { name: '⚡ 2× XP Boost Chip (1h) — 250 🪙', value: 'xp_chip' },
              { name: '📦 Supply Drop Beacon — 300 🪙', value: 'beacon' },
              { name: '🛡️ Firewall Shield — 200 🪙', value: 'shield' },
              { name: '🏷️ Custom Rank Title Slot — 350 🪙', value: 'title' }
            )
        )
    )
    .addSubcommand(sub =>
      sub.setName('set-title').setDescription('Set your custom Rank card title (after unlocking)')
        .addStringOption(o => o.setName('title').setDescription('Up to 26 characters').setMaxLength(26).setRequired(true))
    )
    .addSubcommand(sub => sub.setName('status').setDescription('Check your active boosts, shields & custom title')),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Cyberware requires PostgreSQL.', flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    const { guildId, user, guild } = interaction;

    if (sub === 'shop') {
      const embed = new EmbedBuilder()
        .setColor(0x00F0FF)
        .setTitle('🛠️ NIGHT CITY CYBERWARE SHOP')
        .setDescription(
          Object.values(ITEMS).map(i => `**${i.name}** — \`${i.price} 🪙\`\n${i.desc}`).join('\n\n')
        )
        .setFooter({ text: 'Use /cyberware buy item:<perk>' });
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    if (sub === 'status') {
      const cw = await getCyberware(guildId, user.id);
      const boostActive = Number(cw.xp_boost_until || 0) > Date.now();
      const embed = new EmbedBuilder()
        .setColor(0x05FFA1)
        .setTitle(`⚙️ ${user.username}'s Cyberware`)
        .addFields(
          { name: '⚡ 2× XP Boost', value: boostActive ? `Active until <t:${Math.floor(Number(cw.xp_boost_until) / 1000)}:R>` : 'Inactive', inline: true },
          { name: '🛡️ Firewall Shields', value: `**${Number(cw.shields || 0)}**`, inline: true },
          { name: '🏷️ Custom Title', value: cw.title_unlocked ? (cw.custom_title ? `\`${cw.custom_title}\`` : 'Unlocked (run `/cyberware set-title`)') : 'Locked (350 🪙)', inline: false }
        );
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    if (sub === 'set-title') {
      const cw = await getCyberware(guildId, user.id);
      if (!cw.title_unlocked) {
        return interaction.reply({ content: '🔒 Unlock the title slot first with `/cyberware buy item:Custom Rank Title Slot` (350 🪙)!', flags: MessageFlags.Ephemeral });
      }
      const title = interaction.options.getString('title').trim();
      await db.query('UPDATE user_cyberware SET custom_title = $1 WHERE guild_id = $2 AND user_id = $3', [title, guildId, user.id]);
      return interaction.reply({ content: `🏷️ Updated your Rank card title to **${title}**! Run \`/rank\` to preview it.`, flags: MessageFlags.Ephemeral });
    }

    const itemKey = interaction.options.getString('item');
    const item = ITEMS[itemKey];
    const cw = await getCyberware(guildId, user.id);
    if (itemKey === 'title' && cw.title_unlocked) {
      return interaction.reply({ content: '✅ You already own the Custom Rank Title slot! Set it with `/cyberware set-title`.', flags: MessageFlags.Ephemeral });
    }

    const bal = await getBalance(guildId, user.id);
    if (Number(bal.coins || 0) < item.price) {
      return interaction.reply({ content: `💸 Need **${item.price} 🪙** (you have **${Number(bal.coins || 0)} 🪙**).`, flags: MessageFlags.Ephemeral });
    }

    await addCoins(guildId, user.id, -item.price);
    await db.query(
      `INSERT INTO user_cyberware (guild_id, user_id) VALUES ($1,$2) ON CONFLICT (guild_id, user_id) DO NOTHING`,
      [guildId, user.id]
    );

    if (itemKey === 'xp_chip') {
      const base = Math.max(Date.now(), Number(cw.xp_boost_until || 0));
      const until = base + 60 * 60 * 1000;
      await db.query('UPDATE user_cyberware SET xp_boost_until = $1 WHERE guild_id = $2 AND user_id = $3', [until, guildId, user.id]);
      return interaction.reply({ content: `⚡ Activated **2× XP Boost** until <t:${Math.floor(until / 1000)}:R>!`, flags: MessageFlags.Ephemeral });
    }
    if (itemKey === 'shield') {
      await db.query('UPDATE user_cyberware SET shields = shields + 1 WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
      return interaction.reply({ content: `🛡️ Installed **+1 Firewall Shield**! Total: **${Number(cw.shields || 0) + 1}**.`, flags: MessageFlags.Ephemeral });
    }
    if (itemKey === 'title') {
      await db.query('UPDATE user_cyberware SET title_unlocked = TRUE WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
      return interaction.reply({ content: '🏷️ Unlocked your **Custom Rank Title** slot! Set it with `/cyberware set-title`.', flags: MessageFlags.Ephemeral });
    }
    if (itemKey === 'beacon') {
      const target = await resolveChannel(guild, 'daily_checkin_channel_id', ['general']) || interaction.channel;
      await spawnDrop(target, 'crate');
      return interaction.reply({ content: `📦 Supply Drop Beacon fired in ${target}! Go claim it!`, flags: MessageFlags.Ephemeral });
    }
  }
};
