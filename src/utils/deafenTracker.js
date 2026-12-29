const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { setAfk } = require('../commands/afk');
const { sendAuditLog, buildAuditEmbed } = require('./auditLog');

const DEAFEN_LIMIT_MS = 30 * 60 * 1000; // 30 minutes
// Map of `${guildId}:${userId}` -> timestamp when member became deafened
const deafenedSince = new Map();

function keyFor(guildId, userId) {
  return `${guildId}:${userId}`;
}

function isAfkChannel(guild, channel) {
  if (!channel) return false;
  if (guild.afkChannelId && channel.id === guild.afkChannelId) return true;
  return channel.name.toLowerCase().includes('afk');
}

function isDeafened(voiceState) {
  return Boolean(voiceState?.selfDeaf || voiceState?.serverDeaf);
}

function updateDeafenState(oldState, newState) {
  const member = newState?.member || oldState?.member;
  const guild = newState?.guild || oldState?.guild;
  if (!member || !guild || member.user?.bot) return;

  const key = keyFor(guild.id, member.id);
  const inChannel = Boolean(newState?.channelId);
  const inAfk = inChannel && isAfkChannel(guild, newState.channel);

  if (inChannel && !inAfk && isDeafened(newState)) {
    // Keep original timestamp if they stayed deafened across a channel switch
    if (!deafenedSince.has(key)) {
      deafenedSince.set(key, Date.now());
    }
  } else {
    deafenedSince.delete(key);
  }
}

function seedDeafenedMembers(client) {
  const now = Date.now();
  let count = 0;
  for (const guild of client.guilds.cache.values()) {
    for (const vs of guild.voiceStates.cache.values()) {
      const member = vs.member;
      if (!member || member.user?.bot) continue;
      if (vs.channelId && !isAfkChannel(guild, vs.channel) && isDeafened(vs)) {
        const key = keyFor(guild.id, member.id);
        if (!deafenedSince.has(key)) {
          deafenedSince.set(key, now);
          count++;
        }
      }
    }
  }
  if (count > 0) {
    console.log(`[AUTO-AFK] Tracking ${count} already-deafened member(s).`);
  }
}

async function getOrCreateAfkChannel(guild) {
  if (guild.afkChannel) return guild.afkChannel;

  const existing = guild.channels.cache.find(
    c => c.type === ChannelType.GuildVoice && c.name.toLowerCase().includes('afk')
  );
  if (existing) return existing;

  // Create a quiet AFK voice channel under the same category as Join To Create / Voice Rooms
  const voiceRef = guild.channels.cache.find(
    c => c.type === ChannelType.GuildVoice && c.name.toLowerCase().includes('join to create')
  );
  const parentId = voiceRef?.parentId || null;

  try {
    const ch = await guild.channels.create({
      name: '💤 AFK',
      type: ChannelType.GuildVoice,
      parent: parentId,
      permissionOverwrites: [
        {
          id: guild.roles.everyone.id,
          deny: [PermissionFlagsBits.Speak]
        }
      ],
      reason: 'Auto-created by THE DUDES Bot for deafened-user Auto-AFK'
    });
    console.log(`[AUTO-AFK] Created AFK voice channel "${ch.name}" (${ch.id}) in ${guild.name}`);
    return ch;
  } catch (err) {
    console.error('[AUTO-AFK ERROR] Could not create AFK voice channel:', err.message);
    return null;
  }
}

async function checkDeafenedMembers(client) {
  const now = Date.now();
  for (const [key, since] of deafenedSince.entries()) {
    if (now - since < DEAFEN_LIMIT_MS) continue;

    const [guildId, userId] = key.split(':');
    const guild = client.guilds.cache.get(guildId);
    if (!guild) {
      deafenedSince.delete(key);
      continue;
    }

    const vs = guild.voiceStates.cache.get(userId);
    const member = vs?.member;
    if (!vs?.channelId || !member || member.user?.bot || !isDeafened(vs) || isAfkChannel(guild, vs.channel)) {
      deafenedSince.delete(key);
      continue;
    }

    const afkChannel = await getOrCreateAfkChannel(guild);
    if (!afkChannel) continue;

    const fromChannelId = vs.channelId;
    const mins = Math.round((now - since) / 60000);

    try {
      await member.voice.setChannel(afkChannel, `Auto-AFK: deafened for ${mins} minutes`);
      deafenedSince.delete(key);
      await setAfk(guild.id, member.id, `Auto-AFK (deafened in voice for ${mins} min)`);

      await sendAuditLog(
        guild,
        buildAuditEmbed({
          title: '💤 Auto-AFK Move',
          color: 0x64748B,
          description: `<@${member.id}> was moved from <#${fromChannelId}> → <#${afkChannel.id}> after being deafened for **${mins} minutes**.`,
          user: member.user
        })
      );
    } catch (err) {
      console.warn(`[AUTO-AFK WARN] Could not move ${member.user?.tag || userId}:`, err.message);
    }
  }
}

module.exports = {
  DEAFEN_LIMIT_MS,
  deafenedSince,
  updateDeafenState,
  seedDeafenedMembers,
  checkDeafenedMembers,
  isAfkChannel
};
