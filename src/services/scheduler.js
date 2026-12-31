const { EmbedBuilder, AttachmentBuilder } = require('discord.js');
const db = require('../db');
const { buildLFGEmbed, buildLFGComponents, activeLFGs } = require('../utils/lfgHelper');
const { buildEventEmbed, buildEventComponents, activeEvents } = require('../commands/event');
const { buildPollEmbed, buildPollComponents, savePoll, activePolls } = require('../commands/poll');
const { buildGiveawayEmbed, buildGiveawayComponents, activeGiveaways, pickWinners } = require('../commands/giveaway');
const { awardXP } = require('../utils/xp');
const { getSettings, updateSetting, resolveChannel } = require('../utils/settings');
const { checkAllFeeds } = require('./feeds');
const { checkDeafenedMembers } = require('../utils/deafenTracker');
const { isAIEnabled, generateText, truncateForDiscord } = require('../utils/ai');
const { updateLFGBoard } = require('./lfgBoard');
const { renderLevelUpCard, renderMvpCard } = require('../utils/cardGenerator');
const { postDailyTopics } = require('./dailyTopic');
const { runHealthWatchdog } = require('./watchdog');
const { driftStockPrices } = require('../commands/stocks');

let timer = null;
let ticking = false;
let minuteCounter = 0;

function getISTDateInfo() {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  return {
    year: ist.getUTCFullYear(),
    month: ist.getUTCMonth() + 1,
    day: ist.getUTCDate(),
    hour: ist.getUTCHours(),
    dow: ist.getUTCDay(), // 0 = Sunday
    dateStr: `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}-${String(ist.getUTCDate()).padStart(2, '0')}`,
    weekStr: `${ist.getUTCFullYear()}-W${Math.ceil((ist.getUTCDate() + 6 - ist.getUTCDay()) / 7)}-${ist.getUTCMonth() + 1}`
  };
}

async function expireOldLFGs(client) {
  if (!db.isDBReady()) return;
  const res = await db.query(
    `SELECT * FROM lfg_sessions WHERE status IN ('open','full') AND expires_at <= $1 LIMIT 20`,
    [Date.now()]
  );
  for (const row of res.rows) {
    const session = {
      messageId: row.message_id,
      channelId: row.channel_id,
      guildId: row.guild_id,
      hostId: row.host_id,
      game: row.game,
      icon: row.icon,
      totalCapacity: Number(row.total_capacity),
      members: Array.isArray(row.members) ? row.members : JSON.parse(row.members || '[]'),
      activity: row.activity,
      note: row.note,
      voiceChannelId: row.voice_channel_id,
      status: 'expired',
      expiresAt: Number(row.expires_at)
    };
    await db.query(`UPDATE lfg_sessions SET status = 'expired' WHERE message_id = $1`, [row.message_id]);
    activeLFGs.delete(row.message_id);
    try {
      const ch = await client.channels.fetch(row.channel_id).catch(() => null);
      const msg = ch ? await ch.messages.fetch(row.message_id).catch(() => null) : null;
      if (msg) await msg.edit({ embeds: [buildLFGEmbed(session)], components: buildLFGComponents(session) });
    } catch {}
  }
}

async function processEvents(client) {
  if (!db.isDBReady()) return;
  const now = Date.now();
  const remRes = await db.query(
    `SELECT * FROM events WHERE reminded = FALSE AND started = FALSE AND starts_at <= $1 AND starts_at > $2 LIMIT 20`,
    [now + 15 * 60 * 1000, now]
  );
  for (const row of remRes.rows) {
    await db.query(`UPDATE events SET reminded = TRUE WHERE message_id = $1`, [row.message_id]);
    const going = Array.isArray(row.going) ? row.going : JSON.parse(row.going || '[]');
    const maybe = Array.isArray(row.maybe) ? row.maybe : JSON.parse(row.maybe || '[]');
    const pingIds = [...new Set([...going, ...maybe])];
    const cached = activeEvents.get(row.message_id);
    if (cached) cached.reminded = true;
    if (pingIds.length === 0) continue;
    const ch = await client.channels.fetch(row.channel_id).catch(() => null);
    if (ch) {
      await ch.send({
        content: `⏰ **Reminder!** **${row.title}** starts <t:${Math.floor(Number(row.starts_at) / 1000)}:R>!\n${pingIds.map(id => `<@${id}>`).join(' ')}`,
        allowedMentions: { users: pingIds }
      }).catch(() => {});
    }
  }

  const startRes = await db.query(
    `SELECT * FROM events WHERE started = FALSE AND starts_at <= $1 LIMIT 20`,
    [now]
  );
  for (const row of startRes.rows) {
    await db.query(`UPDATE events SET started = TRUE WHERE message_id = $1`, [row.message_id]);
    const ev = {
      messageId: row.message_id,
      channelId: row.channel_id,
      guildId: row.guild_id,
      hostId: row.host_id,
      title: row.title,
      category: row.category,
      note: row.note,
      startsAt: Number(row.starts_at),
      going: Array.isArray(row.going) ? row.going : JSON.parse(row.going || '[]'),
      maybe: Array.isArray(row.maybe) ? row.maybe : JSON.parse(row.maybe || '[]'),
      cant: Array.isArray(row.cant) ? row.cant : JSON.parse(row.cant || '[]'),
      reminded: true,
      started: true
    };
    activeEvents.set(row.message_id, ev);
    const ch = await client.channels.fetch(row.channel_id).catch(() => null);
    if (ch) {
      const msg = await ch.messages.fetch(row.message_id).catch(() => null);
      if (msg) await msg.edit({ embeds: [buildEventEmbed(ev)], components: buildEventComponents(true) }).catch(() => {});
      const pingIds = [...new Set(ev.going)];
      if (pingIds.length > 0) {
        await ch.send({
          content: `🚀 **${ev.title}** is starting **NOW**! ${pingIds.map(id => `<@${id}>`).join(' ')}`,
          allowedMentions: { users: pingIds }
        }).catch(() => {});
      }
    }
  }
}

async function closeFinishedPolls(client) {
  if (!db.isDBReady()) return;
  const res = await db.query(
    `SELECT * FROM polls WHERE closed = FALSE AND ends_at IS NOT NULL AND ends_at <= $1 LIMIT 20`,
    [Date.now()]
  );
  for (const row of res.rows) {
    const poll = {
      messageId: row.message_id,
      channelId: row.channel_id,
      guildId: row.guild_id,
      authorId: row.author_id,
      question: row.question,
      options: Array.isArray(row.options) ? row.options : JSON.parse(row.options || '[]'),
      votes: typeof row.votes === 'object' && row.votes !== null ? row.votes : JSON.parse(row.votes || '{}'),
      endsAt: Number(row.ends_at),
      closed: true
    };
    await db.query(`UPDATE polls SET closed = TRUE WHERE message_id = $1`, [row.message_id]);
    activePolls.set(row.message_id, poll);
    const ch = await client.channels.fetch(row.channel_id).catch(() => null);
    if (ch) {
      const msg = await ch.messages.fetch(row.message_id).catch(() => null);
      if (msg) await msg.edit({ embeds: [buildPollEmbed(poll)], components: buildPollComponents(poll) }).catch(() => {});
      const counts = poll.options.map(() => 0);
      for (const idx of Object.values(poll.votes)) if (counts[idx] !== undefined) counts[idx]++;
      const max = Math.max(...counts, 0);
      const winners = max > 0 ? poll.options.filter((_, i) => counts[i] === max) : [];
      if (winners.length > 0) {
        await ch.send(`📊 Poll ended: **${poll.question}**\n🏆 Winner: **${winners.join(' & ')}** (${max} vote${max === 1 ? '' : 's'})`).catch(() => {});
      }
    }
  }
}

async function endFinishedGiveaways(client) {
  if (!db.isDBReady()) return;
  const res = await db.query(
    `SELECT * FROM giveaways WHERE ended = FALSE AND ends_at <= $1 LIMIT 20`,
    [Date.now()]
  );
  for (const row of res.rows) {
    const gw = {
      messageId: row.message_id,
      channelId: row.channel_id,
      guildId: row.guild_id,
      hostId: row.host_id,
      prize: row.prize,
      winnersCount: Number(row.winners_count),
      entries: Array.isArray(row.entries) ? row.entries : JSON.parse(row.entries || '[]'),
      endsAt: Number(row.ends_at),
      ended: true
    };
    const winners = pickWinners(gw.entries, gw.winnersCount);
    await db.query(`UPDATE giveaways SET ended = TRUE WHERE message_id = $1`, [row.message_id]);
    activeGiveaways.set(row.message_id, gw);

    const ch = await client.channels.fetch(row.channel_id).catch(() => null);
    if (ch) {
      const msg = await ch.messages.fetch(row.message_id).catch(() => null);
      if (msg) await msg.edit({ embeds: [buildGiveawayEmbed(gw, winners)], components: buildGiveawayComponents(true) }).catch(() => {});
      if (winners.length > 0) {
        await ch.send({
          content: `🎉 Congratulations ${winners.map(id => `<@${id}>`).join(', ')}! You won **${gw.prize}**!`,
          allowedMentions: { users: winners }
        }).catch(() => {});
      } else {
        await ch.send(`⌛ Giveaway for **${gw.prize}** ended with no entries.`).catch(() => {});
      }
    }
  }
}

async function awardVoiceXP(client) {
  for (const guild of client.guilds.cache.values()) {
    const afkId = guild.afkChannelId;
    for (const state of guild.voiceStates.cache.values()) {
      if (!state.channelId || state.channelId === afkId) continue;
      if (state.selfDeaf || state.serverDeaf) continue;
      const member = state.member;
      if (!member || member.user.bot) continue;
      try {
        const result = await awardXP(guild, member, 10, { voiceMinutes: 1 });
        if (result?.leveledUp) {
          const levelChannel = await resolveChannel(guild, 'level_up_channel_id', []);
          if (levelChannel) {
            const bonus = result.unlockedRoles.length > 0 ? `\nUnlocked role(s): **${result.unlockedRoles.join(', ')}**!` : '';
            try {
              const png = await renderLevelUpCard({
                username: member.displayName || member.user.username,
                level: result.newLevel,
                unlockedRoles: result.unlockedRoles,
                avatarUrl: member.user.displayAvatarURL({ extension: 'png', size: 256 })
              });
              await levelChannel.send({
                content: `🎉 GG <@${member.id}>! Leveled up in voice chat!${bonus}`,
                files: [new AttachmentBuilder(png, { name: 'level-up.png' })],
                allowedMentions: { users: [member.id] }
              });
            } catch {
              levelChannel.send({
                content: `🎉 GG <@${member.id}>! You reached **Level ${result.newLevel}** from voice chat!${bonus}`,
                allowedMentions: { users: [member.id] }
              }).catch(() => {});
            }
          }
        }
      } catch {}
    }

    // Track Duo Synergy shared VC minutes when both partners are in the same non-AFK VC
    if (db.isDBReady()) {
      try {
        const duos = await db.query('SELECT user_id, partner_id FROM user_duos WHERE guild_id = $1', [guild.id]);
        for (const d of duos.rows) {
          const vsA = guild.voiceStates.cache.get(d.user_id);
          const vsB = guild.voiceStates.cache.get(d.partner_id);
          if (vsA?.channelId && vsB?.channelId && vsA.channelId === vsB.channelId && vsA.channelId !== guild.afkChannelId) {
            await db.query(
              'UPDATE user_duos SET shared_minutes = shared_minutes + 1 WHERE guild_id = $1 AND user_id = $2',
              [guild.id, d.user_id]
            );
          }
        }
      } catch {}
    }
  }
}

async function updateMemberCounters(client) {
  const now = Date.now();
  for (const guild of client.guilds.cache.values()) {
    const settings = await getSettings(guild.id);
    let counterId = settings.member_counter_channel_id;

    // Auto-detect an existing "Members:" voice channel if not yet wired in Postgres
    if (!counterId) {
      const detected = guild.channels.cache.find(
        c => c.isVoiceBased() && c.name.toLowerCase().includes('members:')
      );
      if (detected) {
        counterId = detected.id;
        await updateSetting(guild.id, 'member_counter_channel_id', counterId);
        console.log(`[COUNTER] Auto-linked existing counter VC "${detected.name}" (${counterId}) in ${guild.name}`);
      } else {
        continue;
      }
    }

    if (now - Number(settings.member_counter_updated_at || 0) >= 10 * 60 * 1000) {
      try {
        const ch = guild.channels.cache.get(counterId)
          || await guild.channels.fetch(counterId).catch(() => null);
        if (ch) {
          const desired = `👥 Members: ${guild.memberCount}`;
          if (ch.name !== desired) await ch.setName(desired, 'Automatic member counter update');
          await updateSetting(guild.id, 'member_counter_updated_at', now);
        }
      } catch {}
    }

    // Extra live sidebar counters: "In VC: N" & "Count: N"
    if (now - Number(settings.extra_counters_updated_at || 0) >= 10 * 60 * 1000) {
      let inVcId = settings.in_vc_counter_channel_id;
      let countId = settings.count_counter_channel_id;

      if (!inVcId) {
        const det = guild.channels.cache.find(c => c.isVoiceBased() && c.name.toLowerCase().includes('in vc:'));
        if (det) { inVcId = det.id; await updateSetting(guild.id, 'in_vc_counter_channel_id', inVcId); }
      }
      if (!countId) {
        const det = guild.channels.cache.find(c => c.isVoiceBased() && c.name.toLowerCase().includes('count:'));
        if (det) { countId = det.id; await updateSetting(guild.id, 'count_counter_channel_id', countId); }
      }

      if (inVcId) {
        try {
          const vc = guild.channels.cache.get(inVcId) || await guild.channels.fetch(inVcId).catch(() => null);
          if (vc) {
            const liveHumans = guild.voiceStates.cache.filter(
              vs => vs.channelId && vs.channelId !== guild.afkChannelId && vs.member && !vs.member.user.bot
            ).size;
            const desired = `🔊 In VC: ${liveHumans}`;
            if (vc.name !== desired) await vc.setName(desired, 'Live In VC counter update');
          }
        } catch {}
      }

      if (countId) {
        try {
          const cc = guild.channels.cache.get(countId) || await guild.channels.fetch(countId).catch(() => null);
          if (cc) {
            const desired = `🔥 Count: ${Number(settings.counting_current || 0)}`;
            if (cc.name !== desired) await cc.setName(desired, 'Live #counting counter update');
          }
        } catch {}
      }

      if (inVcId || countId) {
        await updateSetting(guild.id, 'extra_counters_updated_at', now);
      }
    }
  }
}

async function processBirthdays(client) {
  if (!db.isDBReady()) return;
  const info = getISTDateInfo();
  const res = await db.query(
    `SELECT * FROM birthdays WHERE month = $1 AND day = $2 AND last_announced_year < $3`,
    [info.month, info.day, info.year]
  );
  for (const b of res.rows) {
    const guild = client.guilds.cache.get(b.guild_id);
    if (!guild) continue;
    const ch = await resolveChannel(guild, 'welcome_channel_id', ['general', 'welcome']);
    if (ch) {
      await ch.send({
        content: `🎂🎉 **Happy Birthday <@${b.user_id}>!** Everyone drop some wishes! 🥳`,
        allowedMentions: { users: [b.user_id] }
      }).catch(() => {});
    }
    await db.query(
      `UPDATE birthdays SET last_announced_year = $1 WHERE guild_id = $2 AND user_id = $3`,
      [info.year, b.guild_id, b.user_id]
    );
  }
}

async function processDailyAndWeekly(client) {
  if (!db.isDBReady()) return;
  const info = getISTDateInfo();

  for (const guild of client.guilds.cache.values()) {
    const settings = await getSettings(guild.id);

    // Daily evening "Game of the Night" Interactive Poll (around 19:30+ IST)
    if (settings.daily_checkin_channel_id && info.hour >= 19 && settings.last_daily_checkin_date !== info.dateStr) {
      const ch = await guild.channels.fetch(settings.daily_checkin_channel_id).catch(() => null);
      if (ch && ch.isTextBased()) {
        const now = Date.now();
        const poll = {
          messageId: null,
          channelId: ch.id,
          guildId: guild.id,
          authorId: client.user.id,
          question: '🌙 Game of the Night — What are we playing?',
          options: ['Valorant', 'Apex Legends', 'Genshin Impact', 'Fortnite', 'Movie Night'],
          votes: {},
          endsAt: now + 4 * 60 * 60 * 1000,
          closed: false,
          createdAt: now
        };
        const sent = await ch.send({
          embeds: [buildPollEmbed(poll)],
          components: buildPollComponents(poll)
        }).catch(() => null);
        if (sent) {
          poll.messageId = sent.id;
          await savePoll(poll);
        }
        await updateSetting(guild.id, 'last_daily_checkin_date', info.dateStr);
      }
    }

    // Weekly automatic Clip of the Week (Sundays at 20:00+ IST)
    if (info.dow === 0 && info.hour >= 20 && settings.last_clip_winner_week !== info.weekStr) {
      const clipsCh = await resolveChannel(guild, 'clips_channel_id', ['clips-and-highlights', 'clips']);
      if (clipsCh) {
        const since = Date.now() - 7 * 24 * 60 * 60 * 1000;
        const res = await db.query(
          `SELECT *, (upvotes - downvotes) AS score FROM clip_votes
           WHERE guild_id = $1 AND kind = 'clip' AND created_at >= $2
           ORDER BY score DESC, upvotes DESC LIMIT 3`,
          [guild.id, since]
        );
        if (res.rows.length > 0) {
          const medals = ['🥇', '🥈', '🥉'];
          const lines = res.rows.map((r, i) =>
            `${medals[i]} <@${r.author_id}> — Score **${r.score}** (⬆️ ${r.upvotes} / ⬇️ ${r.downvotes}) • [Jump](${r.jump_url})`
          );
          const payload = {
            embeds: [
              new EmbedBuilder()
                .setColor(0xF59E0B)
                .setTitle('🎬 Weekly Clip of the Week Winners!')
                .setDescription(lines.join('\n\n'))
                .setTimestamp()
            ]
          };
          try {
            const top = res.rows[0];
            const topMember = await guild.members.fetch(top.author_id).catch(() => null);
            const png = await renderMvpCard({
              title: 'CLIP OF THE WEEK',
              subtitle: 'THE DUDEs Highlight Champion',
              username: topMember?.displayName || topMember?.user?.username || 'Champion',
              statLabel: 'SCORE',
              statValue: String(top.score),
              avatarUrl: topMember?.user?.displayAvatarURL({ extension: 'png', size: 256 })
            });
            payload.files = [new AttachmentBuilder(png, { name: 'clip-winner.png' })];
          } catch {}
          await clipsCh.send(payload).catch(() => {});
        }
        await updateSetting(guild.id, 'last_clip_winner_week', info.weekStr);
      }
    }

    // Weekly AI "Server Wrapped" Recap (Sundays at 20:00+ IST when Gemini is enabled)
    if (isAIEnabled() && info.dow === 0 && info.hour >= 20 && settings.last_wrapped_week !== info.weekStr) {
      const targetCh = await resolveChannel(guild, 'daily_checkin_channel_id', ['general', 'announcements']);
      if (targetCh) {
        try {
          const [topXP, topVC, matchStats, quoteRow] = await Promise.all([
            db.query('SELECT user_id, xp, messages FROM user_xp WHERE guild_id = $1 ORDER BY xp DESC LIMIT 3', [guild.id]),
            db.query('SELECT user_id, voice_minutes FROM user_xp WHERE guild_id = $1 ORDER BY voice_minutes DESC LIMIT 3', [guild.id]),
            db.query('SELECT game, result, COUNT(*)::int AS cnt FROM matches WHERE guild_id = $1 AND created_at >= $2 GROUP BY game, result', [guild.id, Date.now() - 7 * 24 * 3600 * 1000]),
            db.query('SELECT content, author_id FROM quotes WHERE guild_id = $1 ORDER BY id DESC LIMIT 1', [guild.id])
          ]);
          const nameOf = (id) => guild.members.cache.get(id)?.displayName || `<@${id}>`;
          const statsText =
            `Top Chatters: ${topXP.rows.map(r => `${nameOf(r.user_id)} (${r.messages} msgs, ${r.xp} XP)`).join(', ') || 'None'}\n` +
            `VC Kings: ${topVC.rows.map(r => `${nameOf(r.user_id)} (${r.voice_minutes}m)`).join(', ') || 'None'}\n` +
            `Matches this week: ${matchStats.rows.map(r => `${r.game} ${r.result}: ${r.cnt}`).join(', ') || 'None'}\n` +
            `Latest quote: ${quoteRow.rows[0] ? `"${quoteRow.rows[0].content}"` : 'None'}`;

          const recap = await generateText({
            prompt: `Write a short, hype, fun "Weekly Server Wrapped" recap for THE DUDES Discord gaming crew based on these stats. Keep it under 180 words with emojis and bullet highlights.\n\n${statsText}`,
            maxTokens: 350,
            temperature: 0.85
          });

          const wrappedPayload = {
            embeds: [
              new EmbedBuilder()
                .setColor(0xA855F7)
                .setTitle('🎉 THE DUDES — Weekly Server Wrapped')
                .setDescription(truncateForDiscord(recap, 3900))
                .setFooter({ text: 'Powered by Gemini AI • Every Sunday night' })
                .setTimestamp()
            ]
          };
          if (topXP.rows[0]) {
            try {
              const mvp = await guild.members.fetch(topXP.rows[0].user_id).catch(() => null);
              const png = await renderMvpCard({
                title: 'WEEKLY MVP',
                subtitle: 'Top Active Member This Week',
                username: mvp?.displayName || mvp?.user?.username || 'MVP',
                statLabel: 'TOTAL XP',
                statValue: Number(topXP.rows[0].xp || 0).toLocaleString(),
                avatarUrl: mvp?.user?.displayAvatarURL({ extension: 'png', size: 256 })
              });
              wrappedPayload.files = [new AttachmentBuilder(png, { name: 'weekly-mvp.png' })];
            } catch {}
          }
          await targetCh.send(wrappedPayload).catch(() => {});
          await updateSetting(guild.id, 'last_wrapped_week', info.weekStr);
        } catch (err) {
          console.warn('[WRAPPED WARN]', err.message);
        }
      }
    }
  }
}

async function processReminders(client) {
  if (!db.isDBReady()) return;
  const res = await db.query(
    `SELECT * FROM reminders WHERE sent = FALSE AND remind_at <= $1 LIMIT 20`,
    [Date.now()]
  );
  for (const r of res.rows) {
    await db.query('UPDATE reminders SET sent = TRUE WHERE id = $1', [r.id]);
    const text = `⏰ **Reminder:** ${r.message}`;
    let delivered = false;
    try {
      const user = await client.users.fetch(r.user_id).catch(() => null);
      if (user) {
        await user.send(text);
        delivered = true;
      }
    } catch {}
    if (!delivered) {
      const ch = await client.channels.fetch(r.channel_id).catch(() => null);
      if (ch && ch.isTextBased()) {
        await ch.send({
          content: `<@${r.user_id}> ${text}`,
          allowedMentions: { users: [r.user_id] }
        }).catch(() => {});
      }
    }
  }
}

function startScheduler(client) {
  if (timer) return;
  timer = setInterval(async () => {
    if (ticking) return;
    ticking = true;
    minuteCounter++;
    try {
      await expireOldLFGs(client);
      await processEvents(client);
      await closeFinishedPolls(client);
      await endFinishedGiveaways(client);
      await processReminders(client);
      await checkDeafenedMembers(client);
      await awardVoiceXP(client);
      await updateMemberCounters(client);
      await updateLFGBoard(client);
      if (minuteCounter % 15 === 0) {
        await checkAllFeeds(client);
      }
      if (minuteCounter % 30 === 0) {
        await runHealthWatchdog(client);
        await driftStockPrices(client);
      }
      if (minuteCounter % 60 === 0) {
        await processBirthdays(client);
        await processDailyAndWeekly(client);
        await postDailyTopics(client);
      }
    } catch (err) {
      console.error('[SCHEDULER ERROR]', err.message);
    } finally {
      ticking = false;
    }
  }, 60 * 1000);
  console.log('[SCHEDULER] Background scheduler started (60s interval; feeds every 15m; daily/weekly every 60m).');
}

function stopScheduler() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

module.exports = { startScheduler, stopScheduler };
