const db = require('../db');
const { buildLFGEmbed, buildLFGComponents, activeLFGs } = require('../utils/lfgHelper');
const { buildEventEmbed, buildEventComponents, activeEvents } = require('../commands/event');
const { buildPollEmbed, buildPollComponents, activePolls } = require('../commands/poll');
const { awardXP } = require('../utils/xp');
const { getSettings, updateSetting, resolveChannel } = require('../utils/settings');

let timer = null;
let ticking = false;

async function expireOldLFGs(client) {
  if (!db.isDBReady()) return;
  const now = Date.now();
  const res = await db.query(
    `SELECT * FROM lfg_sessions WHERE status IN ('open','full') AND expires_at <= $1 LIMIT 20`,
    [now]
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
      if (msg) {
        await msg.edit({ embeds: [buildLFGEmbed(session)], components: buildLFGComponents(session) });
      }
    } catch (err) {
      console.warn('[SCHEDULER LFG WARN]', err.message);
    }
  }
}

async function processEvents(client) {
  if (!db.isDBReady()) return;
  const now = Date.now();
  const fifteenMin = 15 * 60 * 1000;

  // 15-minute reminders
  const remRes = await db.query(
    `SELECT * FROM events WHERE reminded = FALSE AND started = FALSE AND starts_at <= $1 AND starts_at > $2 LIMIT 20`,
    [now + fifteenMin, now]
  );

  for (const row of remRes.rows) {
    await db.query(`UPDATE events SET reminded = TRUE WHERE message_id = $1`, [row.message_id]);
    const going = Array.isArray(row.going) ? row.going : JSON.parse(row.going || '[]');
    const maybe = Array.isArray(row.maybe) ? row.maybe : JSON.parse(row.maybe || '[]');
    const pingIds = [...new Set([...going, ...maybe])];

    const cached = activeEvents.get(row.message_id);
    if (cached) cached.reminded = true;

    if (pingIds.length === 0) continue;
    try {
      const ch = await client.channels.fetch(row.channel_id).catch(() => null);
      if (ch) {
        await ch.send({
          content: `⏰ **Reminder!** **${row.title}** starts <t:${Math.floor(Number(row.starts_at) / 1000)}:R>!\n${pingIds.map(id => `<@${id}>`).join(' ')}`,
          allowedMentions: { users: pingIds }
        });
      }
    } catch (err) {
      console.warn('[SCHEDULER EVENT REMINDER WARN]', err.message);
    }
  }

  // Mark started events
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

    try {
      const ch = await client.channels.fetch(row.channel_id).catch(() => null);
      if (ch) {
        const msg = await ch.messages.fetch(row.message_id).catch(() => null);
        if (msg) {
          await msg.edit({ embeds: [buildEventEmbed(ev)], components: buildEventComponents(true) });
        }
        const pingIds = [...new Set(ev.going)];
        if (pingIds.length > 0) {
          await ch.send({
            content: `🚀 **${ev.title}** is starting **NOW**! ${pingIds.map(id => `<@${id}>`).join(' ')}`,
            allowedMentions: { users: pingIds }
          });
        }
      }
    } catch (err) {
      console.warn('[SCHEDULER EVENT START WARN]', err.message);
    }
  }
}

async function closeFinishedPolls(client) {
  if (!db.isDBReady()) return;
  const now = Date.now();
  const res = await db.query(
    `SELECT * FROM polls WHERE closed = FALSE AND ends_at IS NOT NULL AND ends_at <= $1 LIMIT 20`,
    [now]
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

    try {
      const ch = await client.channels.fetch(row.channel_id).catch(() => null);
      if (ch) {
        const msg = await ch.messages.fetch(row.message_id).catch(() => null);
        if (msg) {
          await msg.edit({ embeds: [buildPollEmbed(poll)], components: buildPollComponents(poll) });
        }
        const counts = poll.options.map(() => 0);
        for (const idx of Object.values(poll.votes)) {
          if (counts[idx] !== undefined) counts[idx]++;
        }
        const max = Math.max(...counts, 0);
        const winners = max > 0 ? poll.options.filter((_, i) => counts[i] === max) : [];
        if (winners.length > 0) {
          await ch.send(`📊 Poll ended: **${poll.question}**\n🏆 Winner: **${winners.join(' & ')}** (${max} vote${max === 1 ? '' : 's'})`);
        }
      }
    } catch (err) {
      console.warn('[SCHEDULER POLL WARN]', err.message);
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
            const bonus = result.unlockedRoles.length > 0
              ? `\nUnlocked role(s): **${result.unlockedRoles.join(', ')}**!`
              : '';
            levelChannel.send({
              content: `🎉 GG <@${member.id}>! You reached **Level ${result.newLevel}** from voice chat!${bonus}`,
              allowedMentions: { users: [member.id] }
            }).catch(() => {});
          }
        }
      } catch (err) {
        // Ignore transient voice XP errors
      }
    }
  }
}

async function updateMemberCounters(client) {
  const now = Date.now();
  const tenMin = 10 * 60 * 1000;
  for (const guild of client.guilds.cache.values()) {
    const settings = await getSettings(guild.id);
    if (!settings.member_counter_channel_id) continue;
    if (now - Number(settings.member_counter_updated_at || 0) < tenMin) continue;

    try {
      const ch = guild.channels.cache.get(settings.member_counter_channel_id)
        || await guild.channels.fetch(settings.member_counter_channel_id).catch(() => null);
      if (!ch) continue;
      const desired = `👥 Members: ${guild.memberCount}`;
      if (ch.name !== desired) {
        await ch.setName(desired, 'Automatic member counter update');
      }
      await updateSetting(guild.id, 'member_counter_updated_at', now);
    } catch (err) {
      console.warn('[COUNTER WARN]', err.message);
    }
  }
}

function startScheduler(client) {
  if (timer) return;
  timer = setInterval(async () => {
    if (ticking) return;
    ticking = true;
    try {
      await expireOldLFGs(client);
      await processEvents(client);
      await closeFinishedPolls(client);
      await awardVoiceXP(client);
      await updateMemberCounters(client);
    } catch (err) {
      console.error('[SCHEDULER ERROR]', err.message);
    } finally {
      ticking = false;
    }
  }, 60 * 1000);
  console.log('[SCHEDULER] Background scheduler started (60s interval).');
}

module.exports = { startScheduler };
