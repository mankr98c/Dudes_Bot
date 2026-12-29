const { Events } = require('discord.js');
const db = require('../db');

async function syncReactionCounts(reaction) {
  if (!db.isDBReady()) return;
  const emoji = reaction.emoji.name;
  if (emoji !== '⬆️' && emoji !== '⬇️') return;

  try {
    if (reaction.partial) await reaction.fetch();
    const message = reaction.message.partial ? await reaction.message.fetch() : reaction.message;
    if (!message.guild) return;

    const upCount = Math.max(0, (message.reactions.cache.get('⬆️')?.count || 1) - 1);
    const downCount = Math.max(0, (message.reactions.cache.get('⬇️')?.count || 1) - 1);

    await db.query(
      `UPDATE clip_votes SET upvotes = $1, downvotes = $2 WHERE message_id = $3`,
      [upCount, downCount, message.id]
    );
  } catch (err) {
    // Ignore deleted/missing messages
    if (err?.code !== 10008) {
      console.warn('[VOTE SYNC WARN]', err.message);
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
