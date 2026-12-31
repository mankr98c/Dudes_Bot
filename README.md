# 🎮 THE DUDES — Discord Bot & Web Hub

Custom Discord Bot + live Web Dashboard for **THE DUDES** gaming and community server, built with Node.js, [discord.js v14](https://discord.js.org/), and PostgreSQL.

**Live Dashboard:** https://dudesbot-production.up.railway.app

---

## ✨ Features Overview

* **🎭 Self-Role Picker & Onboarding (`/setup-roles`)** — Native Discord **Onboarding** (6 defaults + 9-role prompt), **`#rules` Agree/Disagree gate** (`Verified` role unlocks the 10 shared channels), and `#pick-roles` buttons for **Valorant**, **Apex**, **Genshin**, **Fortnite**, **Mobile Games**, **PC & Console**, **Anime Lounge**, **Movies**, and **Server Pings**.
* **⚡ Quick-Actions Hub (`/setup-hub`)** — Interactive button panel (`Find Squad`, `My Rank`, `My Profile`, `Watchlist Pick`, `Play Trivia`, `Random Drop`, `Daily Coins`, `Support`, `All Commands`) pinned in `#chat-with-bots`.
* **🖼️ PNG Cards (`@resvg/resvg-js`)** — Auto-rendered **Welcome**, **Rank**, **Level-Up**, **Clip of the Week**, and **Weekly MVP** image cards!
* **🔊 Dynamic "Join To Create" Voice Rooms** — Creates `🎮・<Name>'s Room` when joining `Join To Create`, posts a **Voice Room Control Panel** inside the VC text chat (**Lock/Unlock**, **Hide/Unhide**, **Rename**, **Set Limit**, **Kick**, **Transfer Ownership**, plus **Duo 2 / Apex 3 / Valo 5 / Unlimited** presets), auto-transfers ownership if the owner leaves while others remain, and auto-deletes when empty.
* **🎯 Dynamic Presence VC Naming** — Automatically renames temp VCs to match the game the owner is playing (e.g., `🎯・Valorant — MANKY`), rate-limited to once per 5 min and paused if manually renamed.
* **💤 30-Min Deafened Auto-AFK** — Tracks members deafened (`selfDeaf` / `serverDeaf`) in non-AFK voice channels (persists across channel switches, resets on undeafen/leave) and automatically moves them to `💤 AFK`, sets their chat AFK status, and logs to `#mod-logs` after 30 minutes.
* **🪂 Smart LFG Squad Finder & Live Board (`/lfg`)** — Auto-pings the matching game role, adds a clickable **`🔊 Join VC`** button, maintains a pinned auto-updating **Live Squad & Voice Board** in `#lfg`, persists in PostgreSQL, and auto-expires.
* **⚔️ Team Splitter (`/team-split`)** — Randomly splits everyone in your voice channel into **Team A vs Team B** with **Re-Roll** and **Move to 2 VCs** buttons (temp rooms auto-delete when empty).
* **👋 Welcome, Auto-Role & Audit Logs** — Welcome banner in `#welcome`, optional auto-role on join, and `#mod-logs` embeds for joins, leaves, deleted/edited messages, and voice channel activity.
* **🛡️ AutoMod** — Automatically deletes phishing/scam links, unauthorized Discord invites, and mass mentions (6+), logs strikes to Postgres, and auto-timeouts at 3 strikes.
* **🍿 Events & Watchparties (`/event`)** — Schedule Movie Nights, Anime Watchparties, or Gaming Sessions with **Going / Maybe / Can't** RSVPs, 15-minute reminders, and start pings.
* **📊 Polls & Randomizer (`/poll`, `/random`)** — Live button polls with bar charts & auto-close. Randomizer for Valorant maps/agents, Apex legends/drops, Fortnite drops, or custom lists.
* **⭐ XP, Leveling & Tier Roles (`/rank`, `/leaderboard`)** — Earn XP from chatting (15–25 XP, 60s cooldown) and voice chat (10 XP/min), with auto-created Level **5 / 10 / 20 / 35 / 50** roles.
* **🎮 Gamer Profiles (`/profile`)** — Save and share Riot ID, Apex tag, Genshin UID, Fortnite Epic ID, BGMI ID, and bio.
* **💰 Economy, Daily Quests, Mini-Games & Shop (`/economy`, `/quests`, `/trivia`)** — Daily coins with streaks, 3 daily quests (chat, trivia, `/rep`) with a **+150 🪙** all-3 streak bonus, `/economy coinflip`, `/economy blackjack`, `/trivia` (+50 coins & +35 XP), and custom color role shop (500 coins).
* **🏆 Tournaments (`/tournament`)** — Button signups + shuffled single-elimination brackets with automatic round advancement.
* **🎉 Giveaways (`/giveaway`)** — Button-entry giveaways with countdowns and random winner selection.
* **📖 Quotes, Birthdays, AFK, Reminders & Matches** — `/quote`, `/birthday`, `/afk`, `/remind`, and `/match` win-loss tracking.
* **📡 Live Feeds (`/feeds`)** — Track anime airing episodes (**AniList**), **YouTube** uploads (RSS), **Epic Games Free Games**, and **Valorant/Apex/Fortnite/Genshin** news with toggleable game-role auto-pings (`/feeds pings`).
* **✨ Genshin Utilities (`/genshin`)** — Active redeem codes (with HoYoverse direct links) + daily/weekly reset countdowns & resin cap calculator.
* **🎬 Clips, Suggestions & Starboard (`/clip-winner`)** — Auto-reacts `⬆️`/`⬇️` and opens threads in `#clips-and-highlights` & `#suggestions`, posts Sunday **Clip of the Week** winners, and sends messages with `3+` ⭐ (configurable) to `#hall-of-fame`.
* **🎫 Tickets (`/setup-tickets`)** — Private support/report channels opened by button, closed with `.txt` transcripts saved to `#mod-logs`.
* **🤖 Gemini AI Features (`/ask`, `/build`, `/coach`, `/summarize`)** — Gaming/anime Q&A, structured build cards, screenshot coaching, chat summaries, `@mention` replies (with context & 8s cooldown), infinite AI `/trivia`, context-aware AutoMod toxicity filtering, 3-line ticket summaries, and Sunday **Weekly Server Wrapped** recaps *(set `GEMINI_API_KEY` on Railway)*.
* **🎉 Interactive Fun** — Surprise **Supply Drops** & **Mini-Boss Raids** in active `#general`, AI **Daily Debates (Would You Rather)** with threads, and the **`#counting`** mini-game channel with high-score tracking.
* **🌐 Web Dashboard & Admin Panel** — Live **VC & Active LFG** status, Leaderboard, Gamer Profiles, Events, Giveaways, Match History, Quote Wall, plus an **Admin** tab supporting **Discord OAuth2** login (`Manage Server` / Owner) or `DASHBOARD_ADMIN_KEY`.

---

## 📋 All 62 Slash Commands

### Community & Gaming
| Command | Description |
| :--- | :--- |
| `/help` | Private quick reference for commands & live dashboard link |
| `/lfg` | Find teammates with role auto-ping, VC link & auto-expire |
| `/team-split [game]` | Split everyone in your VC into Team A vs Team B (+ Move to 2 VCs) |
| `/event` | Schedule a Movie Night, Anime Watchparty, or Gaming session with RSVPs |
| `/poll` | Create a button poll (2–5 options, optional auto-close) |
| `/random` | Pick random Valorant map/agent, Apex legend/drop, Fortnite drop, or custom list |
| `/profile set\|view\|clear` | Save or show Riot, Apex, Genshin, Fortnite, and BGMI IDs |
| `/genshin timers\|codes` | Daily/weekly resets, resin cap timer, and active redeem codes |
| `/rank [user]` | View XP level card, progress bar, messages & voice hours |
| `/leaderboard [sort]` | Top 10 members by XP or Voice Time |
| `/economy daily\|balance\|coinflip\|blackjack\|shop\|buy-color` | Coins, streaks, mini-games & custom color role shop |
| `/quests` | View today’s 3 daily quests, progress bars & all-3 streak bonus |
| `/trivia` | Gaming & anime trivia button game (+50 coins, +35 XP) |
| `/tournament create\|start\|win` | Single-elimination game night brackets |
| `/quote add\|random\|list` | Save and recall server quotes |
| `/birthday set\|list\|clear` | Register for automatic yearly birthday shoutouts |
| `/afk [reason]` | Set AFK auto-reply status (auto-clears when you chat) |
| `/tag on\|off\|set` | Wear/remove the server clan tag prefix (e.g. `[DUDE] Name`) without needing boosts |
| `/remind me\|list` | Personal reminders (DM or channel ping) |
| `/match log\|stats\|history` | Track match wins/losses, scores & win rates |
| `/server-info` | Display server stats, member count & boosts |
| `/ask <question>` | Ask the Gemini AI gaming & anime assistant |
| `/build <game> <character>` | Generate a structured build/loadout card (Genshin, Valo, Apex, Fortnite, Mobile) |
| `/coach [question] [screenshot]` | AI coaching feedback from a question or attached screenshot |
| `/summarize [messages]` | Summarize the last 10–100 messages in a channel |
| `/watchlist add\|list\|pick\|remove` | Shared Movie & Anime backlog for Movie Nights |
| `/recommend <type> <vibe>` | AI Movie or Anime picks tailored to your vibe |
| `/rep give\|check\|leaderboard` | Daily +1 clutch/good-teammate karma points |
| `/tictactoe @opponent` | Playable 3×3 button Tic-Tac-Toe game |
| `/duel @opponent [bet]` | Secret Rock-Paper-Scissors duel (optional coin bet) |
| `/predict create\|resolve\|cancel` | Server-coin A vs B prediction bets with live odds & auto-payout |
| `/gacha pull\|inventory` | Collectible card pulls (3★–5★, pity counter & duplicate refunds) |
| `/ready-check <game>` | Quick squad roll call with Ready / In 15m / Can't buttons |
| `/roast [@user]` | Friendly Gemini AI roast using real server stats |
| `/intro setup` | Post the interactive **Introduce Yourself** modal & Wave button panel |
| `/cyberware shop\|buy\|set-title\|status` | Spend coins on 2× XP chips, Supply Drop beacons, Firewall shields & Rank titles |
| `/duo pair\|view\|break` | Pair up with a duo partner & track shared VC Synergy Level |
| `/calendar view\|add\|remove` | Patch/reset/event countdown board with 1-tap Remind Me buttons |
| `/playlist add\|list\|random\|remove` | Shared music & anime OP library with genre tags & upvotes |
| `/entrance set\|off\|preview` | Custom opt-in VC jack-in entrance banner (2m cooldown) |
| `/tierlist vote\|render` | Collaborative S/A/B/C/D Cyberpunk PNG tier list |
| `/stocks market\|buy\|sell\|portfolio` | Night City server-coin stock market (`$VALO`, `$APEX`, `$GNSN`, `$FRTN`, `$DUDE`) |
| `/bingo new [theme]` | Interactive 5×5 Cyberpunk PNG Bingo card (+200 coins on Bingo) |
| `/showcase post\|top` | Setup, skin & build screenshots with 1–5 ⭐ ratings |
| `/meme [template]` | Instant Cyberpunk PNG meme caption studio |
| `/fortune` | Daily AI Cyber-Fortune, lucky pick & coin bonus |
| `/matchmake <game>` | Smart online squad finder with 1-tap VC spin-up |

### Admin & Moderation
| Command | Description |
| :--- | :--- |
| `/setup-roles` | Post the interactive game & community self-role button panel |
| `/sync-role-access [mode] [apply]` | Hide/show game & community text/VC channels based on member roles |
| `/setup-rules` | Post the official server rules embed with Agree/Disagree verification buttons |
| `/setup-readme` | Post the full bot & command guide embeds into a Discord channel |
| `/setup-hub` | Post the interactive Quick-Actions Hub button panel |
| `/announce [channel] [ping_role]` | Modal-based styled announcement builder with optional banner & link button |
| `/setup-tickets` | Post the Support / Report ticket panel |
| `/setup-server [apply]` | Preview or create missing recommended categories & channels (non-destructive) |
| `/config view\|set-channel\|set-auto-role\|set-automod\|set-level-roles\|set-genshin-region\|set-starboard-threshold\|create-counter` | Configure channels, AutoMod, auto-role, level roles, region, starboard & member counter |
| `/mod timeout\|kick\|ban\|clear` | Moderation actions with automatic `#mod-logs` entries |
| `/lock [channel] [reason]` | Lock a text channel for `@everyone` |
| `/unlock [channel]` | Unlock a text channel for `@everyone` |
| `/giveaway start` | Launch a button-entry giveaway with auto winner selection |
| `/feeds add-anime\|add-youtube\|add-news\|pings\|list\|remove\|check-now` | Manage live AniList, YouTube, Epic Free Games, news alerts & role pings |
| `/clip-winner [kind] [days]` | Tally top-voted clips or suggestions |

---

## ⚙️ Environment Variables

```env
DISCORD_TOKEN=your_bot_token
CLIENT_ID=your_application_id
GUILD_ID=your_server_id
JOIN_TO_CREATE_CHANNEL_ID=your_join_to_create_vc_id
DATABASE_URL=postgresql://...   # Auto-wired on Railway as ${{Postgres.DATABASE_URL}}
PORT=8080                       # Auto-injected on Railway for the web dashboard

# Optional Web Dashboard Admin Auth (set either or both)
DISCORD_CLIENT_SECRET=          # Enable Discord OAuth2 login (redirect: <PUBLIC_URL>/auth/callback)
DASHBOARD_ADMIN_KEY=            # Optional password key header login
SESSION_SECRET=                 # Optional HMAC secret for session cookies

# Optional Gemini AI (turns on all AI-assisted features)
GEMINI_API_KEY=                 # Get a free key at Google AI Studio
GEMINI_MODEL=gemini-3.8-flash
GEMINI_FAST_MODEL=gemini-3.5-flash-lite
```

Optional role ID overrides (leave empty to auto-match/create by name):
`ROLE_VALORANT_ID`, `ROLE_APEX_ID`, `ROLE_GENSHIN_ID`, `ROLE_FORTNITE_ID`, `ROLE_MOBILE_ID`, `ROLE_PC_CONSOLE_ID`, `ROLE_ANIME_ID`, `ROLE_MOVIES_ID`, `ROLE_NOTIFICATIONS_ID`.

---

## 🚀 Running Locally

```bash
npm install
npm start       # Auto-deploys slash commands, starts bot, Postgres schema, scheduler & dashboard
```
*(In production, the bot and PostgreSQL run 24/7 on Railway and auto-deploy on every push to `main`.)*
