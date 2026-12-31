const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
  MessageFlags
} = require('discord.js');
const db = require('../db');
const { getUserXP, xpForLevel, progressBar } = require('../utils/xp');
const { getBadgesForUser } = require('../utils/badges');
const { renderRankCard } = require('../utils/cardGenerator');
const { getBalance, setDaily } = require('../utils/economyHelper');
const { VALORANT_MAPS, APEX_DROPS, FORTNITE_DROPS, pickRandom } = require('../utils/gameData');
const triviaCmd = require('./trivia');
const helpCmd = require('./help');
const { buildShopPayload } = require('./cyberware');
const { buildDuoCardPayload } = require('./duo');
const { buildCalendarPayload } = require('./calendar');
const { buildPlaylistPayload } = require('./playlist');
const { buildEntrancePayload } = require('./entrance');

function buildHubPayload() {
  const embed = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle('⚡ THE DUDEs — Quick Actions Hub')
    .setDescription(
      'No need to memorize slash commands! Tap any button below:\n\n' +
      '• **🪂 Find Squad** — Quick tip / open LFG channel\n' +
      '• **📊 My Rank** — Generate your live PNG rank card & badges\n' +
      '• **🎮 My Profile** — View your saved Riot / Apex / Genshin / Fortnite IDs\n' +
      '• **🍿 Watchlist Pick** — Pick a random movie or anime for tonight\n' +
      '• **🧠 Play Trivia** — Start a fresh trivia round (+50 coins, +35 XP)\n' +
      '• **🎲 Random Drop** — Random Valo map, Apex drop, or Fortnite drop\n' +
      '• **💰 Daily Coins** — Claim your daily streak bonus\n' +
      '• **🎫 Support** — Open a private staff ticket\n' +
      '• **📖 All Commands** — View the full command guide'
    )
    .setFooter({ text: 'THE DUDEs • Quick Actions Panel' });

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('hub_lfg').setLabel('Find Squad').setEmoji('🪂').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('hub_rank').setLabel('My Rank').setEmoji('📊').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('hub_profile').setLabel('My Profile').setEmoji('🎮').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('hub_watch').setLabel('Watchlist Pick').setEmoji('🍿').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('hub_trivia').setLabel('Play Trivia').setEmoji('🧠').setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('hub_random').setLabel('Random Drop').setEmoji('🎲').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('hub_daily').setLabel('Daily Coins').setEmoji('💰').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('ticket_open').setLabel('Support').setEmoji('🎫').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('hub_help').setLabel('All Commands').setEmoji('📖').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('hub_more').setLabel('More').setEmoji('⚡').setStyle(ButtonStyle.Primary)
  );

  return { embeds: [embed], components: [row1, row2] };
}

async function handleHubButton(interaction) {
  const action = interaction.customId.replace('hub_', '');
  const { guildId, user, guild } = interaction;

  if (action === 'lfg') {
    const lfgCh = guild.channels.cache.find(c => c.isTextBased() && c.name.toLowerCase().includes('lfg'));
    return interaction.reply({
      content: `🪂 Head to ${lfgCh || 'your LFG channel'} and run **` + '`/lfg game:<game> slots:<1-5>`' + `** to auto-ping the squad role and link your VC!`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'rank') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const data = await getUserXP(guildId, user.id);
    let rankText = 'Unranked';
    if (db.isDBReady() && Number(data.xp) > 0) {
      const r = await db.query('SELECT COUNT(*) + 1 AS rank FROM user_xp WHERE guild_id = $1 AND xp > $2', [guildId, Number(data.xp)]);
      if (r.rows[0]) rankText = `#${r.rows[0].rank}`;
    }
    const level = Number(data.level || 0);
    const currentXP = Number(data.xp || 0);
    const floorXP = xpForLevel(level);
    const nextXP = xpForLevel(level + 1);
    const intoLevel = Math.max(0, currentXP - floorXP);
    const needed = Math.max(1, nextXP - floorXP);
    const voiceHours = (Number(data.voice_minutes || 0) / 60).toFixed(1);
    const badges = await getBadgesForUser(guildId, user.id, data);

    try {
      const png = await renderRankCard({
        username: interaction.member?.displayName || user.username,
        level,
        rankText,
        currentXP,
        intoLevel,
        needed,
        messages: Number(data.messages || 0),
        voiceHours,
        badges,
        avatarUrl: user.displayAvatarURL({ extension: 'png', size: 256 })
      });
      return interaction.editReply({ files: [new AttachmentBuilder(png, { name: 'rank-card.png' })] });
    } catch {
      const bar = progressBar(intoLevel, needed, 14);
      return interaction.editReply({
        content: `🏅 **${user.username}** — Rank **${rankText}** • Level **${level}** • **${currentXP} XP**\n\`${bar}\` ${intoLevel}/${needed} XP`
      });
    }
  }

  if (action === 'profile') {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Database offline.', flags: MessageFlags.Ephemeral });
    const r = await db.query('SELECT * FROM user_profiles WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
    const p = r.rows[0];
    if (!p) {
      return interaction.reply({
        content: '🎮 No profile saved yet! Run `/profile set` to add your Riot, Apex, Genshin, Fortnite, or BGMI IDs.',
        flags: MessageFlags.Ephemeral
      });
    }
    const badges = await getBadgesForUser(guildId, user.id);
    const fields = [];
    if (p.riot_id) fields.push({ name: '🎯 Riot', value: `\`${p.riot_id}\``, inline: true });
    if (p.apex_id) fields.push({ name: '🪂 Apex', value: `\`${p.apex_id}\``, inline: true });
    if (p.genshin_uid) fields.push({ name: '✨ Genshin', value: `\`${p.genshin_uid}\``, inline: true });
    if (p.fortnite_id) fields.push({ name: '🏆 Fortnite', value: `\`${p.fortnite_id}\``, inline: true });
    if (p.bgmi_id) fields.push({ name: '📱 Mobile/BGMI', value: `\`${p.bgmi_id}\``, inline: true });
    if (badges.length) fields.push({ name: '🎖️ Badges', value: badges.join(' • '), inline: false });

    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(0x00B4D8).setTitle(`🎮 ${user.username}'s Gamer Card`).setDescription(p.bio || 'Ready to squad up!').addFields(fields)],
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'watch') {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Database offline.', flags: MessageFlags.Ephemeral });
    const r = await db.query('SELECT * FROM watchlist WHERE guild_id = $1 AND watched = FALSE ORDER BY RANDOM() LIMIT 1', [guildId]);
    const item = r.rows[0];
    return interaction.reply({
      content: item
        ? `${item.kind === 'anime' ? '⛩️' : '🍿'} Tonight's random pick: **${item.title}** (#${item.id}, by <@${item.added_by}>)`
        : 'Watchlist is empty! Add titles with `/watchlist add`.',
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'trivia') {
    return triviaCmd.execute(Object.assign(Object.create(Object.getPrototypeOf(interaction)), interaction, {
      options: { getString: () => 'Random' }
    }));
  }

  if (action === 'random') {
    const valo = pickRandom(VALORANT_MAPS);
    const apex = pickRandom(APEX_DROPS);
    const fn = pickRandom(FORTNITE_DROPS);
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle('🎲 Quick Random Picks')
          .addFields(
            { name: '🎯 Valorant Map', value: valo, inline: true },
            { name: '🪂 Apex Drop', value: apex, inline: true },
            { name: '🏆 Fortnite Drop', value: fn, inline: true }
          )
      ],
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'daily') {
    const bal = await getBalance(guildId, user.id);
    const now = Date.now();
    const elapsed = now - Number(bal.last_daily_at || 0);
    const cooldown = 20 * 60 * 60 * 1000;
    if (elapsed < cooldown) {
      return interaction.reply({
        content: `⏳ Daily already claimed! Next one <t:${Math.floor((Number(bal.last_daily_at) + cooldown) / 1000)}:R>.`,
        flags: MessageFlags.Ephemeral
      });
    }
    const streak = elapsed < 48 * 60 * 60 * 1000 ? Number(bal.daily_streak || 0) + 1 : 1;
    const bonus = Math.min(200, (streak - 1) * 20);
    const reward = 100 + bonus;
    const total = Number(bal.coins || 0) + reward;
    await setDaily(guildId, user.id, total, streak, now);
    return interaction.reply({
      content: `🎁 Claimed **+${reward} 🪙** (Streak: **${streak}d**)! Balance: **${total.toLocaleString()} 🪙**.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'help') {
    return helpCmd.execute(interaction);
  }

  if (action === 'more') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('hub_cyberware').setLabel('Cyberware').setEmoji('🛠️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('hub_duo').setLabel('My Duo').setEmoji('🤝').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('hub_calendar').setLabel('Calendar').setEmoji('🗓️').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('hub_playlist').setLabel('Playlist').setEmoji('🎧').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('hub_entrance').setLabel('VC Entrance').setEmoji('⚡').setStyle(ButtonStyle.Secondary)
    );
    return interaction.reply({
      content: '⚡ **More Interactive Tools** — tap any button to open its live panel:',
      components: [row],
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'cyberware') {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Database offline.', flags: MessageFlags.Ephemeral });
    const payload = await buildShopPayload(guildId, user.id);
    return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  }

  if (action === 'duo') {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Database offline.', flags: MessageFlags.Ephemeral });
    const payload = await buildDuoCardPayload(guildId, user.id, true);
    if (!payload) return interaction.reply({ content: '🤝 No duo linked yet! Run `/duo pair partner:@friend`.', flags: MessageFlags.Ephemeral });
    return interaction.reply({ embeds: payload.embeds, components: payload.components, flags: MessageFlags.Ephemeral });
  }

  if (action === 'calendar') {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Database offline.', flags: MessageFlags.Ephemeral });
    const payload = await buildCalendarPayload(guildId);
    return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  }

  if (action === 'playlist') {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Database offline.', flags: MessageFlags.Ephemeral });
    const payload = await buildPlaylistPayload(guildId, null);
    return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  }

  if (action === 'entrance') {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Database offline.', flags: MessageFlags.Ephemeral });
    const payload = await buildEntrancePayload(guildId, user, interaction.member);
    return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  }
}

module.exports = {
  buildHubPayload,
  handleHubButton,
  data: new SlashCommandBuilder()
    .setName('setup-hub')
    .setDescription('Post an interactive Quick-Actions Hub panel in this channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  async execute(interaction) {
    await interaction.channel.send(buildHubPayload());
    return interaction.reply({ content: '✅ Quick-Actions Hub posted! Consider pinning it.', flags: MessageFlags.Ephemeral });
  }
};
