const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../db');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('birthday')
    .setDescription('Register your birthday for automatic server shoutouts')
    .addSubcommand(sub =>
      sub
        .setName('set')
        .setDescription('Set your birthday')
        .addIntegerOption(o => o.setName('month').setDescription('Month (1–12)').setRequired(true).setMinValue(1).setMaxValue(12))
        .addIntegerOption(o => o.setName('day').setDescription('Day (1–31)').setRequired(true).setMinValue(1).setMaxValue(31))
    )
    .addSubcommand(sub =>
      sub.setName('list').setDescription('List all registered birthdays')
    )
    .addSubcommand(sub =>
      sub.setName('clear').setDescription('Remove your birthday')
    ),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({ content: '⚠️ Database is not connected right now.', flags: MessageFlags.Ephemeral });
    }
    const sub = interaction.options.getSubcommand();

    if (sub === 'clear') {
      await db.query('DELETE FROM birthdays WHERE guild_id = $1 AND user_id = $2', [interaction.guildId, interaction.user.id]);
      return interaction.reply({ content: '🗑️ Birthday removed.', flags: MessageFlags.Ephemeral });
    }

    if (sub === 'set') {
      const month = interaction.options.getInteger('month');
      const day = interaction.options.getInteger('day');
      await db.query(
        `INSERT INTO birthdays (guild_id, user_id, month, day, last_announced_year)
         VALUES ($1,$2,$3,$4,0)
         ON CONFLICT (guild_id, user_id)
         DO UPDATE SET month = EXCLUDED.month, day = EXCLUDED.day`,
        [interaction.guildId, interaction.user.id, month, day]
      );
      return interaction.reply({
        content: `🎂 Saved your birthday as **${MONTHS[month - 1]} ${day}**!`,
        flags: MessageFlags.Ephemeral
      });
    }

    const res = await db.query(
      'SELECT * FROM birthdays WHERE guild_id = $1 ORDER BY month ASC, day ASC',
      [interaction.guildId]
    );
    if (res.rows.length === 0) return interaction.reply({ content: 'No birthdays registered yet. Add yours with `/birthday set`!' });

    const lines = res.rows.map(b => `🎂 **${MONTHS[b.month - 1]} ${b.day}** — <@${b.user_id}>`);
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xEC4899)
          .setTitle('🎉 THE DUDES Birthdays')
          .setDescription(lines.join('\n'))
      ]
    });
  }
};
