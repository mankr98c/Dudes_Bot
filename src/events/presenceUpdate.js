const { Events, ActivityType } = require('discord.js');
const { tempChannels, saveTempChannel } = require('../utils/voiceControl');
const { setVoiceChannelStatus, buildVoiceStatusText } = require('../utils/voiceStatus');

const GAME_EMOJIS = {
  valorant: '🎯',
  'apex legends': '🪂',
  'genshin impact': '✨',
  fortnite: '🏆',
  bgmi: '📱',
  minecraft: '⛏️',
  'counter-strike': '🎯',
  'cs2': '🎯'
};

function getGameIcon(name) {
  const lower = name.toLowerCase();
  for (const [key, icon] of Object.entries(GAME_EMOJIS)) {
    if (lower.includes(key)) return icon;
  }
  return '🎮';
}

module.exports = {
  name: Events.PresenceUpdate,
  async execute(oldPresence, newPresence) {
    const member = newPresence?.member;
    const guild = newPresence?.guild;
    if (!member || !guild || member.user.bot) return;

    const voiceChannelId = member.voice?.channelId;
    if (!voiceChannelId) return;

    const meta = tempChannels.get(voiceChannelId);
    if (!meta || meta.ownerId !== member.id || meta.customName) return;

    // Rate-limit Discord channel renames (Discord allows 2 per 10 min)
    const now = Date.now();
    if (now - Number(meta.lastRenamedAt || 0) < 5 * 60 * 1000) return;

    const playing = newPresence.activities?.find(a => a.type === ActivityType.Playing && a.name);
    const desiredName = playing
      ? `${getGameIcon(playing.name)}・${playing.name} — ${member.displayName}`
      : `🎮・${member.displayName}'s Room`;

    const channel = guild.channels.cache.get(voiceChannelId);
    if (!channel) return;
    const truncated = desiredName.slice(0, 95);
    if (channel.name === truncated) return;

    try {
      await channel.setName(truncated, 'Dynamic game presence room rename');
      meta.lastRenamedAt = now;
      await saveTempChannel(meta);
      await setVoiceChannelStatus(voiceChannelId, buildVoiceStatusText(channel, playing?.name || null));
    } catch (err) {
      // Ignore rate-limit or missing perms silently
    }
  }
};
