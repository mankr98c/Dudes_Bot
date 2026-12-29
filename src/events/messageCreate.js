const { Events } = require('discord.js');
const db = require('../db');
const { awardXP } = require('../utils/xp');
const { resolveChannel } = require('../utils/settings');
const { checkAutoMod } = require('../utils/automod');

module.exports = {
  name: Events.MessageCreate,
  async execute(message) {
    if (!message.guild || message.author.bot || message.webhookId) return;

    const { guild, member, channel } = message;

    // 0. AutoMod protection (phishing, invite spam, mass mentions)
    const blocked = await checkAutoMod(message);
    if (blocked) return;

    // 1. Award Text XP (15–25 XP per message, 60s cooldown)
    if (member) {
      try {
        const gain = 15 + Math.floor(Math.random() * 11);
        const result = await awardXP(guild, member, gain, {
          isMessage: true,
          cooldownMs: 60 * 1000
        });

        if (result?.leveledUp) {
          const levelChannel = await resolveChannel(guild, 'level_up_channel_id', []);
          const target = levelChannel || channel;
          const bonus = result.unlockedRoles.length > 0
            ? `\nUnlocked role(s): **${result.unlockedRoles.join(', ')}**!`
            : '';
          target.send({
            content: `🎉 GG <@${member.id}>! You just reached **Level ${result.newLevel}**!${bonus}`,
            allowedMentions: { users: [member.id] }
          }).catch(() => {});
        }
      } catch (err) {
        console.warn('[XP WARN] Message XP failed:', err.message);
      }
    }

    // 2. Clips & Suggestions auto-voting + discussion threads
    try {
      const clipsChannel = await resolveChannel(guild, 'clips_channel_id', ['clips-and-highlights', 'clips']);
      const suggestionsChannel = await resolveChannel(guild, 'suggestions_channel_id', ['suggestions']);

      const isClip = clipsChannel && channel.id === clipsChannel.id &&
        (message.attachments.size > 0 || /https?:\/\/\S+/i.test(message.content));
      const isSuggestion = suggestionsChannel && channel.id === suggestionsChannel.id && message.content.trim().length > 0;

      if (isClip || isSuggestion) {
        const kind = isClip ? 'clip' : 'suggestion';
        await message.react('⬆️').catch(() => {});
        await message.react('⬇️').catch(() => {});

        if (db.isDBReady()) {
          await db.query(
            `INSERT INTO clip_votes (message_id, channel_id, guild_id, author_id, kind, upvotes, downvotes, jump_url, created_at)
             VALUES ($1, $2, $3, $4, $5, 0, 0, $6, $7)
             ON CONFLICT (message_id) DO NOTHING`,
            [message.id, channel.id, guild.id, message.author.id, kind, message.url, Date.now()]
          );
        }

        if (channel.isTextBased() && !channel.isThread() && typeof message.startThread === 'function') {
          const threadName = isClip
            ? `🎬 ${message.author.username}'s Clip`
            : `💡 ${message.content.slice(0, 60)}`;
          await message.startThread({
            name: threadName.slice(0, 95),
            autoArchiveDuration: 1440
          }).catch(() => {});
        }
      }
    } catch (err) {
      console.warn('[CLIP/SUGGESTION WARN]', err.message);
    }
  }
};
