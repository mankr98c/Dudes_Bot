const { Events } = require('discord.js');
const { syncReactionCounts } = require('./messageReactionAdd');

module.exports = {
  name: Events.MessageReactionRemove,
  async execute(reaction, user) {
    if (user?.bot) return;
    await syncReactionCounts(reaction);
  }
};
