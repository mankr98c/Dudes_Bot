const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const db = require('../db');
const { getSettings } = require('./settings');
const { checkAllFeeds } = require('../services/feeds');
const { renderHeaderBanner } = require('./cardGenerator');
const { VALORANT_MAPS, APEX_DROPS, FORTNITE_DROPS, pickRandom } = require('./gameData');
const { getUserXP, xpForLevel, progressBar } = require('./xp');
const { getQuestStatus, QUEST_DEFS } = require('./quests');
const { getBalance } = require('./economyHelper');
const { buildShopPayload } = require('../commands/cyberware');
const { buildDuoCardPayload } = require('../commands/duo');
const { buildCalendarPayload } = require('../commands/calendar');
const { buildPlaylistPayload } = require('../commands/playlist');
const { buildEntrancePayload } = require('../commands/entrance');
const { buildHubPayload } = require('../commands/setupHub');
const { buildRulesComponents } = require('../commands/setupRules');
const { buildReadmeEmbeds } = require('../commands/setupReadme');
const helpCmd = require('../commands/help');
const serverInfoCmd = require('../commands/serverInfo');
const leaderboardCmd = require('../commands/leaderboard');
const genshinCmd = require('../commands/genshin');

// Every single one of the 55 registered slash commands grouped into 4 panels
const PANELS = [
  {
    key: 'admin',
    title: '🛠️ PANEL 1/4 — Admin, Setup & Moderation (13)',
    bannerTitle: 'ADMIN & SETUP DECK',
    bannerSub: 'Staff panels, channel locks, AutoMod, announcements & config',
    color: 0xFF2A6D,
    c1: '#ff2a6d',
    c2: '#fcee0a',
    commands: [
      { id: 'setup-roles', label: 'setup-roles', emoji: '🎭', style: 'Primary', desc: 'Post the interactive 9-role self-assign button panel.', syntax: '/setup-roles', example: 'Run in #pick-roles', run: 'setup_roles_hint' },
      { id: 'setup-rules', label: 'setup-rules', emoji: '📜', style: 'Primary', desc: 'Post the official server rules embed with Agree/Disagree verification buttons.', syntax: '/setup-rules', example: 'Run in #rules', run: 'setup_rules_preview' },
      { id: 'setup-hub', label: 'setup-hub', emoji: '⚡', style: 'Success', desc: 'Post the Quick Actions Hub panel (10 buttons incl. More drawer).', syntax: '/setup-hub', example: 'Run in #chat-with-bots', run: 'setup_hub_preview' },
      { id: 'setup-tickets', label: 'setup-tickets', emoji: '🎫', style: 'Primary', desc: 'Post the private Support & Report ticket opener panel.', syntax: '/setup-tickets', example: 'Run in #tickets' },
      { id: 'setup-readme', label: 'setup-readme', emoji: '📖', style: 'Secondary', desc: 'Post the full 4-embed server & bot guide into the channel.', syntax: '/setup-readme', example: 'Run in #announcements or #chat-with-bots', run: 'setup_readme_preview' },
      { id: 'setup-server', label: 'setup-server', emoji: '🏗️', style: 'Secondary', desc: 'Preview or safely create any missing recommended categories/channels (non-destructive).', syntax: '/setup-server [apply:true|false]', example: '/setup-server apply:false' },
      { id: 'sync-role-access', label: 'sync-role-access', emoji: '🔐', style: 'Secondary', desc: 'Preview or lock game & community text/VC channels by role.', syntax: '/sync-role-access [mode] [apply]', example: '/sync-role-access apply:false' },
      { id: 'announce', label: 'announce', emoji: '📣', style: 'Success', desc: 'Open a modal embed builder with optional color, banner URL, link button & role ping.', syntax: '/announce [channel] [ping_role]', example: '/announce channel:#announcements ping_role:@Server Announcements' },
      { id: 'config', label: 'config', emoji: '⚙️', style: 'Primary', desc: 'View or update pinned channels, AutoMod, level roles, auto-role, Genshin region, starboard & counters.', syntax: '/config view | set-channel | set-auto-role | set-automod | set-level-roles | set-genshin-region | set-starboard-threshold | set-counter | create-counter', example: '/config view', run: 'config_view' },
      { id: 'mod', label: 'mod', emoji: '🛡️', style: 'Danger', desc: 'Timeout, kick, ban, or bulk-clear messages (logged to #mod-logs).', syntax: '/mod timeout|kick|ban|clear', example: '/mod clear amount:10' },
      { id: 'lock', label: 'lock', emoji: '🔒', style: 'Danger', desc: 'Lock a text channel so @everyone cannot send messages.', syntax: '/lock [channel] [reason]', example: '/lock reason:"Maintenance"' },
      { id: 'unlock', label: 'unlock', emoji: '🔓', style: 'Success', desc: 'Unlock a previously locked text channel.', syntax: '/unlock [channel]', example: '/unlock' },
      { id: 'clip-winner', label: 'clip-winner', emoji: '🎬', style: 'Secondary', desc: 'Tally top-voted clips or suggestions over the last N days.', syntax: '/clip-winner [kind:clip|suggestion] [days:7]', example: '/clip-winner kind:clip days:7' }
    ]
  },
  {
    key: 'feeds',
    title: '📡 PANEL 2/4 — Feeds, Events, Utility & Info (13)',
    bannerTitle: 'FEEDS & UTILITY DECK',
    bannerSub: 'YouTube/Dexerto/AniList feeds, giveaways, events, reminders & server info',
    color: 0x00F0FF,
    c1: '#00f0ff',
    c2: '#b026ff',
    commands: [
      { id: 'feeds', label: 'feeds', emoji: '📡', style: 'Primary', desc: 'Track YouTube channels, Dexerto game news, Epic Free Games & AniList anime episodes (+ role ping toggle).', syntax: '/feeds add-anime|add-youtube|add-news|pings|list|remove|check-now', example: '/feeds list', run: 'feeds_list' },
      { id: 'giveaway', label: 'giveaway', emoji: '🎉', style: 'Success', desc: 'Launch button-entry giveaways with countdowns and automatic random winner draw.', syntax: '/giveaway start prize:<text> minutes:<N> [winners:1]', example: '/giveaway start prize:"Nitro Basic" minutes:60 winners:1' },
      { id: 'event', label: 'event', emoji: '🍿', style: 'Primary', desc: 'Schedule Movie Nights, Anime Watchparties or Gaming Sessions with RSVPs & 15m pings.', syntax: '/event title:<text> category:<type> starts_in_minutes:<N>', example: '/event title:"Valo Customs" category:Gaming starts_in_minutes:60' },
      { id: 'poll', label: 'poll', emoji: '📊', style: 'Primary', desc: 'Create live bar-chart polls with 2–5 button options and optional auto-close.', syntax: '/poll question:<text> options:<a|b|c> [minutes]', example: '/poll question:"Map?" options:"Ascent|Haven|Bind"' },
      { id: 'calendar', label: 'calendar', emoji: '🗓️', style: 'Success', desc: 'Live countdown board for patch days, resets & events with Remind Me + Add modal.', syntax: '/calendar view | add | remove', example: '/calendar view', run: 'calendar_view' },
      { id: 'server-info', label: 'server-info', emoji: '📊', style: 'Secondary', desc: 'Display live member count, channels, roles, and boost status.', syntax: '/server-info', example: '/server-info', run: 'server_info' },
      { id: 'help', label: 'help', emoji: '❓', style: 'Secondary', desc: 'Open the member-facing private quick command guide & dashboard link.', syntax: '/help', example: '/help', run: 'help' },
      { id: 'afk', label: 'afk', emoji: '💤', style: 'Secondary', desc: 'Set an AFK auto-reply when pinged (auto-clears when you chat next).', syntax: '/afk [reason]', example: '/afk reason:"Dinner"' },
      { id: 'remind', label: 'remind', emoji: '⏰', style: 'Secondary', desc: 'Set personal timed reminders (DM or channel ping).', syntax: '/remind me minutes:<N> message:<text> | list', example: '/remind me minutes:30 message:"Queue Apex"' },
      { id: 'tag', label: 'tag', emoji: '🏷️', style: 'Secondary', desc: 'Equip or customize the boost-free clan tag nickname prefix (e.g. [DUDE] Name).', syntax: '/tag on | off | set', example: '/tag on' },
      { id: 'birthday', label: 'birthday', emoji: '🎂', style: 'Secondary', desc: 'Register for automatic yearly birthday shoutouts.', syntax: '/birthday set month:<1-12> day:<1-31> | list | clear', example: '/birthday list' },
      { id: 'entrance', label: 'entrance', emoji: '⚡', style: 'Primary', desc: 'Interactive custom VC jack-in entrance banner with edit modal & toggle.', syntax: '/entrance set | off | preview', example: '/entrance preview', run: 'entrance_view' },
      { id: 'intro', label: 'intro', emoji: '👋', style: 'Secondary', desc: 'Post the interactive Introduce Yourself modal + Wave button panel.', syntax: '/intro setup', example: 'Run in #welcome' }
    ]
  },
  {
    key: 'gaming',
    title: '🎮 PANEL 3/4 — Gaming, Squads & AI (15)',
    bannerTitle: 'GAMING & AI DECK',
    bannerSub: 'LFG, ready checks, team splits, stats, Genshin tools & Gemini AI',
    color: 0xFCEE0A,
    c1: '#fcee0a',
    c2: '#00f0ff',
    commands: [
      { id: 'lfg', label: 'lfg', emoji: '🪂', style: 'Success', desc: 'Find teammates with role auto-ping, Join VC link button, live board & auto-expiry.', syntax: '/lfg game:<game> slots:<1-5> [activity] [note]', example: '/lfg game:Valorant slots:4 activity:Comp' },
      { id: 'ready-check', label: 'ready-check', emoji: '✅', style: 'Success', desc: 'Quick squad roll call with Ready Now / In 15m / Can’t buttons.', syntax: '/ready-check game:<game> [slots] [note]', example: '/ready-check game:Valorant slots:5' },
      { id: 'team-split', label: 'team-split', emoji: '⚔️', style: 'Primary', desc: 'Shuffle everyone in your VC into Team A vs Team B with Re-Roll & Move to 2 VCs.', syntax: '/team-split [game]', example: '/team-split game:Valorant' },
      { id: 'match', label: 'match', emoji: '📈', style: 'Secondary', desc: 'Log match wins/losses/scores and view server win rates.', syntax: '/match log | stats | history', example: '/match stats' },
      { id: 'profile', label: 'profile', emoji: '🎮', style: 'Secondary', desc: 'Save or display Riot, Apex, Genshin, Fortnite & BGMI/Mobile IGNs.', syntax: '/profile set | view | clear', example: '/profile view' },
      { id: 'random', label: 'random', emoji: '🎲', style: 'Primary', desc: 'Pick random Valorant map/agent, Apex legend/drop, Fortnite drop, or custom list.', syntax: '/random [kind]', example: '/random', run: 'random_pick' },
      { id: 'genshin', label: 'genshin', emoji: '✨', style: 'Primary', desc: 'Live active redeem codes (direct HoYoverse links), reset timers & resin calculator.', syntax: '/genshin timers [resin_now] | codes', example: '/genshin codes', run: 'genshin_codes' },
      { id: 'ask', label: 'ask', emoji: '🤖', style: 'Secondary', desc: 'Ask Gemini AI any gaming, tech, or anime question.', syntax: '/ask question:<text>', example: '/ask question:"Best Vandal crosshair?"' },
      { id: 'build', label: 'build', emoji: '🧩', style: 'Secondary', desc: 'Generate a structured build or loadout card via Gemini AI.', syntax: '/build game:<game> character:<name>', example: '/build game:Genshin character:Furina' },
      { id: 'coach', label: 'coach', emoji: '🧠', style: 'Secondary', desc: 'AI coaching feedback from a question or attached gameplay screenshot.', syntax: '/coach [question] [screenshot]', example: '/coach question:"How to hold Ascent A?"' },
      { id: 'summarize', label: 'summarize', emoji: '📝', style: 'Secondary', desc: 'AI recap of the last 10–100 messages in any channel.', syntax: '/summarize [messages:30]', example: '/summarize messages:40' },
      { id: 'recommend', label: 'recommend', emoji: '🎯', style: 'Secondary', desc: 'AI Movie or Anime picks tailored to your vibe.', syntax: '/recommend type:<movie|anime> vibe:<text>', example: '/recommend type:anime vibe:"cyberpunk action"' },
      { id: 'roast', label: 'roast', emoji: '🔥', style: 'Danger', desc: 'Friendly AI roast using real XP, VC hours, rep, match record & quotes (blocked by Firewall Shield!).', syntax: '/roast [@user]', example: '/roast @friend' },
      { id: 'duo', label: 'duo', emoji: '🤝', style: 'Success', desc: 'Pair up with a duo partner, track shared VC synergy & send high-fives.', syntax: '/duo pair | view | break', example: '/duo view', run: 'duo_view' },
      { id: 'matchmake', label: 'matchmake', emoji: '🧭', style: 'Primary', desc: 'Match online squadmates by game & saved /profile IGN with 1-tap VC spin-up.', syntax: '/matchmake game:<game>', example: '/matchmake game:Valorant' }
    ]
  },
  {
    key: 'community',
    title: '💰 PANEL 4/4 — Economy, Games, XP & Community (21)',
    bannerTitle: 'ECONOMY & GAMES DECK',
    bannerSub: 'XP cards, quests, Cyberware shop, gacha, predictions, playlist & mini-games',
    color: 0x05FFA1,
    c1: '#05ffa1',
    c2: '#ff0090',
    commands: [
      { id: 'rank', label: 'rank', emoji: '🏅', style: 'Primary', desc: 'Render your Cyberpunk PNG Rank card with XP bar, badges & custom title.', syntax: '/rank [@user]', example: '/rank', run: 'rank_me' },
      { id: 'leaderboard', label: 'leaderboard', emoji: '🏆', style: 'Primary', desc: 'Top 10 members ranked by Total XP or Voice Time.', syntax: '/leaderboard [sort:xp|voice]', example: '/leaderboard sort:xp', run: 'leaderboard' },
      { id: 'quests', label: 'quests', emoji: '📋', style: 'Success', desc: 'Check today’s 3 daily IST quests (chat, trivia, rep), progress & +150 coin streak bonus.', syntax: '/quests', example: '/quests', run: 'quests_me' },
      { id: 'economy', label: 'economy', emoji: '💰', style: 'Success', desc: 'Daily coin streaks, balance, coinflip, blackjack & custom color role shop (500 coins).', syntax: '/economy daily | balance | coinflip | blackjack | shop | buy-color', example: '/economy balance', run: 'economy_bal' },
      { id: 'cyberware', label: 'cyberware', emoji: '🛠️', style: 'Primary', desc: 'Interactive storefront: 2× XP chip, Supply Drop beacon, Firewall shield & Rank title.', syntax: '/cyberware shop | buy | set-title | status', example: '/cyberware shop', run: 'cyberware_shop' },
      { id: 'gacha', label: 'gacha', emoji: '✨', style: 'Primary', desc: '1× (100 🪙) or 5× (450 🪙) collectible card pulls with 4★/5★ pity & duplicate refunds.', syntax: '/gacha pull [count:1|5] | inventory', example: '/gacha pull count:5' },
      { id: 'predict', label: 'predict', emoji: '🔮', style: 'Secondary', desc: 'Server-coin A vs B prediction bets with live odds bars & auto-payout.', syntax: '/predict create | resolve | cancel', example: '/predict create question:"Win tonight?" option_a:Yes option_b:No stake:50' },
      { id: 'trivia', label: 'trivia', emoji: '🧠', style: 'Secondary', desc: 'Gaming & anime trivia button game (+50 coins & +35 XP; AI infinite mode).', syntax: '/trivia [category]', example: '/trivia category:Valorant' },
      { id: 'tournament', label: 'tournament', emoji: '🥇', style: 'Secondary', desc: 'Button-signup single-elimination brackets with automatic round advancement.', syntax: '/tournament create | start | win', example: '/tournament create title:"Valo 1v1" game:Valorant' },
      { id: 'tictactoe', label: 'tictactoe', emoji: '❌', style: 'Secondary', desc: 'Interactive 3×3 button Tic-Tac-Toe against another member.', syntax: '/tictactoe opponent:@user', example: '/tictactoe opponent:@friend' },
      { id: 'duel', label: 'duel', emoji: '✂️', style: 'Secondary', desc: 'Secret Rock-Paper-Scissors duel with optional coin wager.', syntax: '/duel opponent:@user [bet]', example: '/duel opponent:@friend bet:100' },
      { id: 'rep', label: 'rep', emoji: '🙌', style: 'Secondary', desc: 'Give +1 teammate karma (20h cooldown) & view rep leaderboard.', syntax: '/rep give | check | leaderboard', example: '/rep leaderboard' },
      { id: 'watchlist', label: 'watchlist', emoji: '🎬', style: 'Secondary', desc: 'Shared Movie & Anime backlog with random picker and Watched button.', syntax: '/watchlist add | list | pick | remove', example: '/watchlist list' },
      { id: 'playlist', label: 'playlist', emoji: '🎧', style: 'Success', desc: 'Interactive shared music & anime OP library with genre filter, modal add & upvotes.', syntax: '/playlist add | list | random | remove', example: '/playlist list', run: 'playlist_view' },
      { id: 'quote', label: 'quote', emoji: '💬', style: 'Secondary', desc: 'Save and recall legendary server/VC quotes.', syntax: '/quote add | random | list', example: '/quote random' },
      { id: 'tierlist', label: 'tierlist', emoji: '🖼️', style: 'Primary', desc: 'Vote S/A/B/C/D on any topic & render a shareable Cyberpunk PNG tier list.', syntax: '/tierlist vote | render', example: '/tierlist render topic:"Valorant Agents"' },
      { id: 'stocks', label: 'stocks', emoji: '📈', style: 'Success', desc: 'Night City fake-coin stock market ($VALO, $APEX, $GNSN, $FRTN, $DUDE).', syntax: '/stocks market | buy | sell | portfolio', example: '/stocks market' },
      { id: 'bingo', label: 'bingo', emoji: '🎲', style: 'Primary', desc: 'Interactive 5×5 Cyberpunk PNG Bingo card (+200 coins on 5 in a row!).', syntax: '/bingo new [theme:Gaming|Movie]', example: '/bingo new theme:Gaming' },
      { id: 'showcase', label: 'showcase', emoji: '📸', style: 'Secondary', desc: 'Post setups, skins or builds for 1–5 ⭐ ratings & Top Showcase leaderboard.', syntax: '/showcase post | top', example: '/showcase top' },
      { id: 'meme', label: 'meme', emoji: '😂', style: 'Secondary', desc: 'Modal-based instant Cyberpunk PNG meme caption studio.', syntax: '/meme [template]', example: '/meme template:nightcity' },
      { id: 'fortune', label: 'fortune', emoji: '🔮', style: 'Success', desc: 'Daily AI Cyber-Fortune, lucky agent/legend pick & +25..100 coin bonus.', syntax: '/fortune', example: '/fortune' }
    ]
  }
];

const ALL_COMMANDS = new Map();
for (const panel of PANELS) {
  for (const cmd of panel.commands) ALL_COMMANDS.set(cmd.id, { ...cmd, panelTitle: panel.title, color: panel.color });
}

const STYLE_MAP = {
  Primary: ButtonStyle.Primary,
  Success: ButtonStyle.Success,
  Danger: ButtonStyle.Danger,
  Secondary: ButtonStyle.Secondary
};

function chunkRows(items, size = 5) {
  const rows = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(new ActionRowBuilder().addComponents(items.slice(i, i + size)));
  }
  return rows;
}

async function buildPanelPayload(panel) {
  const desc = panel.commands
    .map(c => `${c.emoji} **\`/${c.label}\`** — ${c.desc}`)
    .join('\n');

  const embed = new EmbedBuilder()
    .setColor(panel.color)
    .setTitle(panel.title)
    .setDescription(`${desc}\n\n👇 **Tap any command button below** for full syntax, examples & 1-tap live actions!`)
    .setImage(`attachment://${panel.key}-banner.png`)
    .setFooter({ text: 'THE DUDEs // ADMIN-CORE Interactive Command Deck (62 Total)' });

  const buttons = panel.commands.map(c =>
    new ButtonBuilder()
      .setCustomId(`cmdref_${c.id}`)
      .setLabel(`/${c.label}`)
      .setEmoji(c.emoji)
      .setStyle(STYLE_MAP[c.style] || ButtonStyle.Secondary)
  );

  const bannerPng = await renderHeaderBanner({
    title: panel.bannerTitle,
    subtitle: panel.bannerSub,
    accentFrom: panel.c1,
    accentTo: panel.c2
  });

  return {
    embeds: [embed],
    components: chunkRows(buttons, 5),
    files: [{ attachment: bannerPng, name: `${panel.key}-banner.png` }]
  };
}

async function handleCmdRefButton(interaction) {
  const id = interaction.customId.replace('cmdref_', '');
  const cmd = ALL_COMMANDS.get(id);
  if (!cmd) {
    return interaction.reply({ content: '⚠️ Command details not found.', flags: MessageFlags.Ephemeral });
  }

  const embed = new EmbedBuilder()
    .setColor(cmd.color)
    .setTitle(`${cmd.emoji} /${cmd.label}`)
    .setDescription(cmd.desc)
    .addFields(
      { name: '⌨️ Syntax', value: `\`\`\`\n${cmd.syntax}\n\`\`\``, inline: false },
      { name: '💡 Example', value: `\`${cmd.example}\``, inline: false }
    )
    .setFooter({ text: cmd.panelTitle });

  const components = [];
  if (cmd.run) {
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`cmdrun_${cmd.run}`)
          .setLabel('Run / Open Live')
          .setEmoji('▶️')
          .setStyle(ButtonStyle.Success)
      )
    );
  }
  return interaction.reply({ embeds: [embed], components, flags: MessageFlags.Ephemeral });
}

async function handleCmdRunButton(interaction) {
  const action = interaction.customId.replace('cmdrun_', '');
  const { guild, guildId, user, member } = interaction;

  if (action === 'config_view') {
    const s = await getSettings(guildId);
    const embed = new EmbedBuilder()
      .setColor(0x00F0FF)
      .setTitle('⚙️ Live Server Config')
      .addFields(
        { name: 'AutoMod', value: s.automod_enabled ? '🟢 ON' : '⚫ OFF', inline: true },
        { name: 'Level Roles', value: s.level_roles_enabled ? '🟢 ON' : '⚫ OFF', inline: true },
        { name: 'Feed Role Pings', value: s.feed_role_pings !== false ? '🟢 ON' : '⚫ OFF', inline: true },
        { name: 'Genshin Region', value: String(s.genshin_region || 'asia').toUpperCase(), inline: true },
        { name: 'Starboard ⭐', value: String(s.starboard_threshold || 3), inline: true },
        { name: 'Server Tag', value: `[${s.server_tag || 'DUDE'}]`, inline: true },
        { name: 'Counting High Score', value: `**${Number(s.counting_high_score || 0)}** (now ${Number(s.counting_current || 0)})`, inline: true }
      );
    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  if (action === 'feeds_list') {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ DB offline.', flags: MessageFlags.Ephemeral });
    const res = await db.query('SELECT * FROM tracked_feeds WHERE guild_id = $1 ORDER BY id ASC', [guildId]);
    const lines = res.rows.map(f => `**#${f.id}** • \`${f.kind}\` **${f.label}** → <#${f.channel_id}>`);
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('cmdrun_feeds_check').setLabel('Check All Now').setEmoji('🔄').setStyle(ButtonStyle.Primary)
    );
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(0x00F0FF).setTitle(`📡 Tracked Feeds (${res.rows.length})`).setDescription(lines.length ? lines.join('\n') : 'None yet.')],
      components: [row],
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'feeds_check') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const sent = await checkAllFeeds(interaction.client, guildId);
    return interaction.editReply({ content: `✅ Feed check complete. Posted **${sent}** new update(s).` });
  }

  if (action === 'cyberware_shop') return interaction.reply({ ...(await buildShopPayload(guildId, user.id)), flags: MessageFlags.Ephemeral });
  if (action === 'calendar_view') return interaction.reply({ ...(await buildCalendarPayload(guildId)), flags: MessageFlags.Ephemeral });
  if (action === 'playlist_view') return interaction.reply({ ...(await buildPlaylistPayload(guildId, null)), flags: MessageFlags.Ephemeral });
  if (action === 'entrance_view') return interaction.reply({ ...(await buildEntrancePayload(guildId, user, member)), flags: MessageFlags.Ephemeral });
  if (action === 'duo_view') {
    const p = await buildDuoCardPayload(guildId, user.id, true);
    return p
      ? interaction.reply({ embeds: p.embeds, components: p.components, flags: MessageFlags.Ephemeral })
      : interaction.reply({ content: 'No duo linked yet! Run `/duo pair`.', flags: MessageFlags.Ephemeral });
  }
  if (action === 'setup_hub_preview') return interaction.reply({ ...buildHubPayload(), flags: MessageFlags.Ephemeral });
  if (action === 'setup_rules_preview') return interaction.reply({ content: 'Preview of **#rules** buttons:', components: buildRulesComponents(), flags: MessageFlags.Ephemeral });
  if (action === 'setup_readme_preview') return interaction.reply({ embeds: buildReadmeEmbeds(), flags: MessageFlags.Ephemeral });
  if (action === 'setup_roles_hint') return interaction.reply({ content: '🎭 Live panel is in `#🎭・pick-roles`. Run `/setup-roles` inside any channel to repost it there.', flags: MessageFlags.Ephemeral });
  if (action === 'help') return helpCmd.execute(interaction);
  if (action === 'server_info') return serverInfoCmd.execute(interaction);
  if (action === 'leaderboard') {
    return leaderboardCmd.execute(Object.assign(Object.create(Object.getPrototypeOf(interaction)), interaction, {
      options: { getString: () => 'xp' }
    }));
  }
  if (action === 'genshin_codes') {
    return genshinCmd.execute(Object.assign(Object.create(Object.getPrototypeOf(interaction)), interaction, {
      options: { getSubcommand: () => 'codes', getInteger: () => null }
    }));
  }
  if (action === 'random_pick') {
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(0xFCEE0A).setTitle('🎲 Quick Random Picks').addFields(
        { name: '🎯 Valorant', value: pickRandom(VALORANT_MAPS), inline: true },
        { name: '🪂 Apex', value: pickRandom(APEX_DROPS), inline: true },
        { name: '🏆 Fortnite', value: pickRandom(FORTNITE_DROPS), inline: true }
      )],
      flags: MessageFlags.Ephemeral
    });
  }
  if (action === 'quests_me') {
    const s = await getQuestStatus(guildId, user.id);
    const lines = Object.values(QUEST_DEFS).map(d => {
      const done = Boolean(s[d.claimedCol]);
      const v = Math.min(d.target, Number(s[d.col] || 0));
      return `${done ? '✅' : '⬜'} **${d.label}** \`${progressBar(v, d.target, 8)}\` ${v}/${d.target}`;
    });
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(0xF59E0B).setTitle('📋 Your Daily Quests').setDescription(`${lines.join('\n')}\n\n🔥 Streak: **${s.streak}d**`)],
      flags: MessageFlags.Ephemeral
    });
  }
  if (action === 'rank_me') {
    const d = await getUserXP(guildId, user.id);
    const lvl = Number(d.level || 0);
    const into = Math.max(0, Number(d.xp || 0) - xpForLevel(lvl));
    const need = Math.max(1, xpForLevel(lvl + 1) - xpForLevel(lvl));
    return interaction.reply({
      content: `🏅 **${user.username}** — Level **${lvl}** • **${Number(d.xp || 0).toLocaleString()} XP**\n\`${progressBar(into, need, 12)}\` ${into}/${need} XP *(run \`/rank\` for full PNG card!)*`,
      flags: MessageFlags.Ephemeral
    });
  }
  if (action === 'economy_bal') {
    const bal = await getBalance(guildId, user.id);
    return interaction.reply({
      content: `💰 **Balance:** **${Number(bal.coins || 0).toLocaleString()} 🪙** • Daily Streak: **${Number(bal.daily_streak || 0)}d**`,
      flags: MessageFlags.Ephemeral
    });
  }
  return interaction.reply({ content: 'ℹ️ Run this slash command directly in chat for full options.', flags: MessageFlags.Ephemeral });
}

module.exports = {
  PANELS,
  ALL_COMMANDS,
  buildPanelPayload,
  handleCmdRefButton,
  handleCmdRunButton
};
