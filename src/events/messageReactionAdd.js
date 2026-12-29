const { Events, EmbedBuilder } = require('discord.js');
const db = require('../db');
const { getSettings, resolveChannel } = require('../utils/settings');

async function syncReactionCounts(reaction) {
  const emoji = reaction.emoji.name;

  try {
    if (reaction.partial) await reaction.fetch();
    const message = reaction.message.partial ? await reaction.message.fetch() : reaction.message;
    if (!message.guild) return;

    // 1. Clips / Suggestions upvote tracking
    if ((emoji === '⬆️' || emoji === '⬇️') && db.isDBReady()) {
      const upCount = Math.max(0, (message.reactions.cache.get('⬆️')?.count || 1) - 1);
      const downCount = Math.max(0, (message.reactions.cache.get('⬇️')?.count || 1) - 1);
      await db.query(
        `UPDATE clip_votes SET upvotes = $1, downvotes = $2 WHERE message_id = $3`,
        [upCount, downCount, message.id]
      );
    }

    // 2. Starboard (#hall-of-fame)
    if (emoji === '⭐' && !message.author?.bot && db.isDBReady()) {
      const settings = await getSettings(message.guild.id);
      const threshold = Number(settings.starboard_threshold || 3);
      const starChannel = await resolveChannel(message.guild, 'starboard_channel_id', ['hall-of-fame', 'starboard']);
      if (!starChannel || starChannel.id === message.channelId) return;

      const starCount = reaction.count || 0;
      const existing = await db.query(
        'SELECT * FROM starboard WHERE source_message_id = $1',
        [message.id]
      );

      if (starCount < threshold && !existing.rows[0]) return;

      const embed = new EmbedBuilder()
        .setColor(0xFACC15)
        .setAuthor({
          name: message.author?.username || 'Member',
          iconURL: message.author?.displayAvatarURL({ size: 64 }) || undefined
        })
        .setDescription(message.content || '_[Media / Attachment]_')
        .addFields({ name: 'Source', value: `[Jump to message](${message.url}) in <#${message.channelId}>` })
        .setTimestamp(message.createdTimestamp);

      const firstImg = message.attachments.find(a => a.contentType?.startsWith('image/'));
      if (firstImg) embed.setImage(firstImg.url);

      const contentText = `⭐ **${starCount}** | <#${message.channelId}>`;

      if (existing.rows[0]) {
        const sbMsg = await starChannel.messages.fetch(existing.rows[0].starboard_message_id).catch(() => null);
        if (sbMsg) {
          await sbMsg.edit({ content: contentText, embeds: [embed] }).catch(() => {});
        }
        await db.query('UPDATE starboard SET stars = $1 WHERE source_message_id = $2', [starCount, message.id]);
      } else if (starCount >= threshold) {
        const posted = await starChannel.send({ content: contentText, embeds: [embed] }).catch(() => null);
        if (posted) {
          await db.query(
            `INSERT INTO starboard (source_message_id, starboard_message_id, guild_id, channel_id, stars, created_at)
             VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (source_message_id) DO NOTHING`,
            [message.id, posted.id, message.guild.id, starChannel.id, starCount, Date.now()]
          );
        }
      }
    }
  } catch (err) {
    if (err?.code !== 10008) {
      console.warn('[REACTION SYNC WARN]', err.message);
    }
  }
}

module.exports = {
  name: Events.MessageReactionAdd,
  async execute(reaction, user) {
    if (user?.bot) return;
    await syncReactionCounts(reaction);
  },
  syncReactionCounts
};
