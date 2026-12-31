const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../db');
const { QUEST_DEFS, getQuestStatus } = require('../utils/quests');
const { progressBar } = require('../utils/xp');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('quests')
    .setDescription('View today’s daily quests, progress bars & completion streak'),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({ content: '⚠️ Daily quests require PostgreSQL.', flags: MessageFlags.Ephemeral });
    }
    const status = await getQuestStatus(interaction.guildId, interaction.user.id);
    const lines = Object.values(QUEST_DEFS).map(def => {
      const done = Boolean(status[def.claimedCol]);
      const val = Math.min(def.target, Number(status[def.col] || 0));
      const bar = progressBar(val, def.target, 10);
      return `${done ? '✅' : '⬜'} **${def.label}**\n\`${bar}\` ${val}/${def.target} • Reward: **+${def.coins} 🪙** & **+${def.xp} XP**`;
    });

    const embed = new EmbedBuilder()
      .setColor(0xF59E0B)
      .setTitle(`📋 ${interaction.user.username}'s Daily Quests`)
      .setDescription(
        `${lines.join('\n\n')}\n\n` +
        `🔥 **All-3 Streak:** **${status.streak} day(s)** — finish all 3 today for a **+150 🪙** bonus!`
      )
      .setFooter({ text: `Resets daily at midnight IST • ${status.day}` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }
};
