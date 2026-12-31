const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require('discord.js');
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

async function buildShopPayload(guildId, userId) {
  const [bal, cw] = await Promise.all([getBalance(guildId, userId), getCyberware(guildId, userId)]);
  const boostActive = Number(cw.xp_boost_until || 0) > Date.now();
  const embed = new EmbedBuilder()
    .setColor(0x00F0FF)
    .setTitle('🛠️ NIGHT CITY CYBERWARE SHOP')
    .setDescription(
      `💰 **Your Balance:** **${Number(bal.coins || 0).toLocaleString()} 🪙**\n` +
      `⚡ **2× XP:** ${boostActive ? `Active until <t:${Math.floor(Number(cw.xp_boost_until) / 1000)}:R>` : 'Inactive'}  •  ` +
      `🛡️ **Shields:** **${Number(cw.shields || 0)}**  •  ` +
      `🏷️ **Title:** ${cw.title_unlocked ? (cw.custom_title ? `\`${cw.custom_title}\`` : 'Unlocked') : 'Locked'}\n\n` +
      Object.values(ITEMS).map(i => `**${i.name}** — \`${i.price} 🪙\`\n${i.desc}`).join('\n\n')
    )
    .setFooter({ text: 'Tap any button below to buy or edit instantly!' });

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('cw_buy_xp_chip').setLabel('2× XP (250)').setEmoji('⚡').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('cw_buy_beacon').setLabel('Drop Beacon (300)').setEmoji('📦').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('cw_buy_shield').setLabel('Shield (200)').setEmoji('🛡️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(cw.title_unlocked ? 'cw_title' : 'cw_buy_title')
      .setLabel(cw.title_unlocked ? 'Edit Title' : 'Title Slot (350)')
      .setEmoji('🏷️')
      .setStyle(ButtonStyle.Primary)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('cw_refresh').setLabel('Refresh Balance').setEmoji('🔄').setStyle(ButtonStyle.Secondary)
  );
  return { embeds: [embed], components: [row1, row2] };
}

async function purchaseItem(guild, guildId, userId, channel, itemKey) {
  const item = ITEMS[itemKey];
  if (!item) return { ok: false, msg: '⚠️ Unknown item.' };
  const cw = await getCyberware(guildId, userId);
  if (itemKey === 'title' && cw.title_unlocked) {
    return { ok: false, msg: '✅ You already own the Custom Rank Title slot! Tap **Edit Title**.' };
  }
  const bal = await getBalance(guildId, userId);
  if (Number(bal.coins || 0) < item.price) {
    return { ok: false, msg: `💸 Need **${item.price} 🪙** (you have **${Number(bal.coins || 0)} 🪙**).` };
  }

  await addCoins(guildId, userId, -item.price);
  await db.query(
    `INSERT INTO user_cyberware (guild_id, user_id) VALUES ($1,$2) ON CONFLICT (guild_id, user_id) DO NOTHING`,
    [guildId, userId]
  );

  if (itemKey === 'xp_chip') {
    const base = Math.max(Date.now(), Number(cw.xp_boost_until || 0));
    const until = base + 60 * 60 * 1000;
    await db.query('UPDATE user_cyberware SET xp_boost_until = $1 WHERE guild_id = $2 AND user_id = $3', [until, guildId, userId]);
    return { ok: true, msg: `⚡ Activated **2× XP Boost** until <t:${Math.floor(until / 1000)}:R>!` };
  }
  if (itemKey === 'shield') {
    await db.query('UPDATE user_cyberware SET shields = shields + 1 WHERE guild_id = $1 AND user_id = $2', [guildId, userId]);
    return { ok: true, msg: `🛡️ Installed **+1 Firewall Shield**! Total: **${Number(cw.shields || 0) + 1}**.` };
  }
  if (itemKey === 'title') {
    await db.query('UPDATE user_cyberware SET title_unlocked = TRUE WHERE guild_id = $1 AND user_id = $2', [guildId, userId]);
    return { ok: true, msg: '🏷️ Unlocked your **Custom Rank Title** slot! Tap **Edit Title** to set it.' };
  }
  if (itemKey === 'beacon') {
    const target = await resolveChannel(guild, 'daily_checkin_channel_id', ['general']) || channel;
    await spawnDrop(target, 'crate');
    return { ok: true, msg: `📦 Supply Drop Beacon fired in ${target}! Go claim it!` };
  }
  return { ok: false, msg: '⚠️ Unknown item.' };
}

async function handleCyberwareButton(interaction) {
  if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Cyberware requires PostgreSQL.', flags: MessageFlags.Ephemeral });
  const { customId, guildId, user, guild, channel } = interaction;

  if (customId === 'cw_title') {
    const cw = await getCyberware(guildId, user.id);
    const modal = new ModalBuilder().setCustomId('cwmodal_title').setTitle('Set Custom Rank Card Title').addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('title')
          .setLabel('Your custom title (max 26 chars)')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(26)
          .setRequired(true)
          .setValue(cw.custom_title || '')
          .setPlaceholder('e.g. Night City Netrunner')
      )
    );
    return interaction.showModal(modal);
  }

  if (customId === 'cw_refresh') {
    const payload = await buildShopPayload(guildId, user.id);
    return interaction.update(payload);
  }

  if (customId.startsWith('cw_buy_')) {
    const itemKey = customId.replace('cw_buy_', '');
    const res = await purchaseItem(guild, guildId, user.id, channel, itemKey);
    const payload = await buildShopPayload(guildId, user.id);
    await interaction.update(payload);
    return interaction.followUp({ content: res.msg, flags: MessageFlags.Ephemeral });
  }
}

async function handleCyberwareModal(interaction) {
  const title = interaction.fields.getTextInputValue('title').trim();
  await db.query(
    `INSERT INTO user_cyberware (guild_id, user_id, custom_title, title_unlocked)
     VALUES ($1,$2,$3,TRUE)
     ON CONFLICT (guild_id, user_id) DO UPDATE SET custom_title = EXCLUDED.custom_title`,
    [interaction.guildId, interaction.user.id, title]
  );
  return interaction.reply({
    content: `🏷️ Updated your Rank card title to **${title}**! Run \`/rank\` to preview it.`,
    flags: MessageFlags.Ephemeral
  });
}

module.exports = {
  ITEMS,
  getCyberware,
  consumeShield,
  buildShopPayload,
  handleCyberwareButton,
  handleCyberwareModal,
  data: new SlashCommandBuilder()
    .setName('cyberware')
    .setDescription('Interactive Cyberware perk shop (2× XP chips, beacons, shields & titles)')
    .addSubcommand(sub => sub.setName('shop').setDescription('Open the interactive Cyberware storefront'))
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
    const { guildId, user, guild, channel } = interaction;

    if (sub === 'shop' || sub === 'status') {
      const payload = await buildShopPayload(guildId, user.id);
      return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'set-title') {
      const cw = await getCyberware(guildId, user.id);
      if (!cw.title_unlocked) {
        return interaction.reply({ content: '🔒 Unlock the title slot first inside `/cyberware shop` (350 🪙)!', flags: MessageFlags.Ephemeral });
      }
      const title = interaction.options.getString('title').trim();
      await db.query('UPDATE user_cyberware SET custom_title = $1 WHERE guild_id = $2 AND user_id = $3', [title, guildId, user.id]);
      return interaction.reply({ content: `🏷️ Updated your Rank card title to **${title}**! Run \`/rank\` to preview it.`, flags: MessageFlags.Ephemeral });
    }

    const res = await purchaseItem(guild, guildId, user.id, channel, interaction.options.getString('item'));
    return interaction.reply({ content: res.msg, flags: MessageFlags.Ephemeral });
  }
};
