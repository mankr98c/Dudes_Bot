const { ActivityType, Events } = require('discord.js');
const { initDB } = require('../db');
const { startScheduler } = require('../services/scheduler');
const { startDashboard } = require('../web/server');
const { seedDeafenedMembers } = require('../utils/deafenTracker');

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    console.log(`[BOT ONLINE] Logged in as ${client.user.tag}!`);
    console.log(`[SERVERS] Serving ${client.guilds.cache.size} server(s).`);

    client.user.setPresence({
      activities: [
        {
          name: 'THE DUDES | /lfg & /event',
          type: ActivityType.Playing
        }
      ],
      status: 'online'
    });

    await initDB();
    seedDeafenedMembers(client);
    startScheduler(client);
    startDashboard(client);
  }
};
