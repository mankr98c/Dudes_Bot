const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  MessageFlags
} = require('discord.js');

const DASHBOARD_URL = 'https://dudesbot-production.up.railway.app';

function buildReadmeEmbeds() {
  const intro = new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle('📖 THE DUDES — Server & Bot Guide')
    .setDescription(
      `Welcome to **THE DUDES**! Everything on the server is powered by **THE DUDE'S Bot** — 24/7 with live database persistence.\n\n` +
      `🌐 **Live Web Dashboard:** [dudesbot-production.up.railway.app](${DASHBOARD_URL})\n` +
      `*(Leaderboard, Gamer Profiles, Events, Giveaways, Match History & Quote Wall)*\n\n` +
      '🎭 **Quick Start:**\n' +
      '• Read `#rules` and click **✅ I Agree** to unlock all server channels.\n' +
      '• Pick your roles (**Valorant, Apex, Genshin, Fortnite, Mobile Games, PC & Console, Anime Lounge, Movies, Server Pings**) in **Onboarding** or `#pick-roles`.\n' +
      '• Tap buttons in the **Quick Actions Hub** (`/setup-hub`) — no need to memorize commands!\n' +
      '• Save your IGNs with `/profile set` so the squad can add you anytime.\n' +
      '• Join **`➕ Join To Create`** to spawn your own private VC with Lock, Hide, Rename, Limit, Kick, Transfer & `📣 Ping Squad` controls (auto-names from your game, live VC status subtitles, auto-transfers if you leave, auto-AFK after 30 min deafened)!'
    );

  const gaming = new EmbedBuilder()
    .setColor(0xE11D48)
    .setTitle('🎮 Gaming, Squads & Utilities')
    .setDescription(
      '• **`/lfg`** — Find teammates! Auto-pings the game role, adds a `🔊 Join VC` button, updates the pinned **Live Squad Board**, and auto-expires.\n' +
      '• **`/profile set | view | clear`** — Save/view Riot ID, Apex tag, Genshin UID, Fortnite Epic ID, BGMI ID & bio.\n' +
      '• **`/match log | stats | history`** — Log wins/losses/scores and track server win rates.\n' +
      '• **`/random`** — Random Valorant map/agent, Apex legend/drop, Fortnite drop, or custom list.\n' +
      '• **`/team-split [game]`** — Shuffle everyone in your VC into Team A vs Team B (+ Move to 2 VCs).\n' +
      '• **`/genshin timers`** — Daily/weekly reset countdowns + resin cap calculator (`resin_now`).\n' +
      '• **`/genshin codes`** — Live active redeem codes with direct HoYoverse links.\n' +
      '• **`/ask`**, **`/build`**, **`/coach`** *(+ screenshot!)* — Gemini AI gaming/anime help, build cards & coaching.\n' +
      '• **`/server-info`** — Live member counts, channels, and boost status.'
    );

  const community = new EmbedBuilder()
    .setColor(0x22C55E)
    .setTitle('🍿 Community, XP & Fun')
    .setDescription(
      '• **`/event`** — Movie/Anime/Gaming scheduler (RSVPs + 15m reminder).\n' +
      '• **`/watchlist`** & **`/recommend`** — Shared Movie/Anime backlog & AI mood picks.\n' +
      '• **`/poll`** — Button-based polls (2–5 options, live bar chart, optional auto-close + evening Game of the Night auto-poll).\n' +
      '• **`/rank`** & **`/leaderboard`** — PNG **Welcome, Rank, Level-Up & Weekly MVP cards**! Earn XP from chatting (15–25 XP/msg, 60s cooldown) & VC (10 XP/min). Auto-unlocks Level **5 / 10 / 20 / 35 / 50** roles!\n' +
      '• **`/quests`** — 3 daily quests (chat, trivia, `/rep`) with progress bars, streak counter & **+150 🪙** all-3 bonus!\n' +
      '• **`/economy daily | balance | coinflip | blackjack | shop | buy-color`** — Daily coins & streaks, mini-games, and custom color roles (500 coins).\n' +
      '• **`/trivia`** — Gaming & anime trivia (**+50 coins & +35 XP**; infinite AI mode!).\n' +
      '• **`/summarize [messages]`** — AI chat recap (*"What did I miss?"*).\n' +
      '• **`@THE DUDE\'S Bot`** — Reply naturally when mentioned in chat (Gemini AI).\n' +
      '• **`/quote add | random | list`** — Save legendary VC moments.\n' +
      '• **`/birthday set | list | clear`** — Automatic yearly birthday shoutouts.\n' +
      '• **`/afk [reason]`** — Auto-reply when pinged while away.\n' +
      '• **`/remind me | list`** — Personal reminders (DM or channel ping).\n' +
      '• **`/tournament create | start | win`** — Single-elimination game night brackets.\n' +
      '• **`/tictactoe`**, **`/duel`**, **`/rep`**, **`/gacha`** & **`/predict`** — Mini-games, karma, collectible card pulls & coin predictions!\n' +
      '• **`/ready-check`**, **`/roast`**, **`/intro setup`**, **`/cyberware`** — Squad roll calls, AI roasts, intro cards, perk shop (2× XP, shields, custom titles) & `#counting`!\n' +
      '• **`/duo`**, **`/calendar`**, **`/playlist`**, **`/entrance`**, **`/matchmake`** — Squad synergy, countdowns, music vault, VC banners & matchmaking!\n' +
      '• **`/tierlist`**, **`/stocks`**, **`/bingo`**, **`/showcase`**, **`/meme`**, **`/fortune`** — PNG tier lists, fake stocks, Bingo, setup battles, meme studio & daily fortunes!\n' +
      '• **Surprise Drops & Daily Debates** — Active `#general` spawns Supply Drop Crates, Mini-Boss Raids & daily Would You Rather threads!\n' +
      '• **`/tag on | off | set`** — Boost-free server tag nickname prefix.\n' +
      '• **`/help`** — Private quick command reference for any member.\n' +
      '• **Clips, Suggestions & Starboard** — Posts in `#clips-and-highlights` / `#suggestions` get `⬆️`/`⬇️` voting + threads, weekly Clip of the Week MVP PNG card, and ⭐ reactions send top messages to `#hall-of-fame`!'
    );

  const staff = new EmbedBuilder()
    .setColor(0xF59E0B)
    .setTitle('🛡️ Staff, Automation & Live Feeds')
    .setDescription(
      '• **`/setup-roles`**, **`/setup-rules`** *(Agree/Disagree gate!)*, **`/setup-hub`**, **`/setup-tickets`**, **`/setup-readme`** — Post interactive server panels.\n' +
      '• **`/announce`** — Modal embed builder with optional color, banner URL, link button & role ping.\n' +
      '• **`/setup-server [apply]`** & **`/sync-role-access`** — Create recommended channels & lock channels by role.\n' +
      '• **`/config`** — Pin channels (`welcome`, `mod-logs`, `clips`, `suggestions`, `level-up`, `daily-checkin`, `news`, `anime`, `starboard`), set auto-role, toggle AutoMod/level roles, set Genshin region, or wire a live **Members: N** counter.\n' +
      '• **`/mod timeout | kick | ban | clear`**, **`/lock`**, **`/unlock`** — Moderation & channel lockdown logged to `#mod-logs`.\n' +
      '• **`/giveaway start`** — Button-entry giveaways with automatic random winner selection.\n' +
      '• **`/feeds add-anime | add-youtube | add-news | pings | list | remove | check-now`** — Live AniList episode alerts, YouTube uploads, Epic Free Games & game news with optional game role auto-pings (every 15 min).\n' +
      '• **`/clip-winner`** — Manually tally top clips or suggestions.\n' +
      '• **AutoMod** — Blocks scam/phishing links, unauthorized invites & mass mentions (6+), logs strikes, and auto-timeouts at 3 strikes.'
    )
    .setFooter({ text: 'THE DUDES • Always online on Railway + PostgreSQL' })
    .setTimestamp();

  return [intro, gaming, community, staff];
}

module.exports = {
  buildReadmeEmbeds,
  data: new SlashCommandBuilder()
    .setName('setup-readme')
    .setDescription('Post the full THE DUDES bot & command guide embeds to this channel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const embeds = buildReadmeEmbeds();
    await interaction.channel.send({ embeds });
    return interaction.editReply({ content: '✅ Posted the full bot & server guide to this channel!' });
  }
};
