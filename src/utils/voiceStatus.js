const config = require('../config');

const lastStatusUpdate = new Map();
const lastStatusText = new Map();

async function setVoiceChannelStatus(channelId, statusText) {
  if (!channelId || !config.token) return;
  const clean = String(statusText || '').slice(0, 480);
  if (lastStatusText.get(channelId) === clean) return;

  const now = Date.now();
  if (now - (lastStatusUpdate.get(channelId) || 0) < 8000) return;

  lastStatusUpdate.set(channelId, now);
  lastStatusText.set(channelId, clean);

  try {
    await fetch(`https://discord.com/api/v10/channels/${channelId}/voice-status`, {
      method: 'PUT',
      headers: {
        Authorization: `Bot ${config.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ status: clean })
    });
  } catch (err) {
    // Non-fatal if channel deleted or Discord rate-limits
  }
}

function buildVoiceStatusText(channel, gameName = null) {
  const count = [...(channel?.members?.values() || [])].filter(m => !m.user?.bot).length;
  if (count === 0) return '';
  const name = gameName || (channel?.name || '').replace(/^[^a-zA-Z0-9]+/, '').trim();
  if (name.toLowerCase().includes('afk')) return '💤 AFK Lounge';
  if (gameName) return `🎮 Playing ${gameName} • ${count} in VC`;
  return `🔊 ${count} member${count === 1 ? '' : 's'} vibing`;
}

module.exports = {
  setVoiceChannelStatus,
  buildVoiceStatusText
};
