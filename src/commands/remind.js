const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../db');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('remind')
    .setDescription('Set a personal reminder (DM or channel ping)')
    .addSubcommand(sub =>
      sub
        .setName('me')
        .setDescription('Create a reminder')
        .addIntegerOption(o => o.setName('in_minutes').setDescription('Remind in how many minutes? (1–43200)').setRequired(true).setMinValue(1).setMaxValue(43200))
        .addStringOption(o => o.setName('message').setDescription('What should I remind you about?').setRequired(true).setMaxLength(300))
    )
    .addSubcommand(sub =>
      sub.setName('list').setDescription('List your upcoming reminders')
    ),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({ content: '⚠️ Reminders require PostgreSQL to be connected.', flags: MessageFlags.Ephemeral });
    }
    const sub = interaction.options.getSubcommand();

    if (sub === 'me') {
      const minutes = interaction.options.getInteger('in_minutes');
      const message = interaction.options.getString('message').trim();
      const remindAt = Date.now() + minutes * 60 * 1000;

      await db.query(
        `INSERT INTO reminders (guild_id, channel_id, user_id, message, remind_at, sent, created_at)
         VALUES ($1,$2,$3,$4,$5,FALSE,$6)`,
        [interaction.guildId, interaction.channelId, interaction.user.id, message, remindAt, Date.now()]
      );

      return interaction.reply({
        content: `⏰ Got it! I'll remind you <t:${Math.floor(remindAt / 1000)}:R>: **${message}**`,
        flags: MessageFlags.Ephemeral
      });
    }

    const res = await db.query(
      'SELECT * FROM reminders WHERE guild_id = $1 AND user_id = $2 AND sent = FALSE ORDER BY remind_at ASC LIMIT 10',
      [interaction.guildId, interaction.user.id]
    );
    if (res.rows.length === 0) {
      return interaction.reply({ content: 'You have no upcoming reminders.', flags: MessageFlags.Ephemeral });
    }
    const lines = res.rows.map(r => `• <t:${Math.floor(Number(r.remind_at) / 1000)}:R> — **${r.message}**`);
    return interaction.reply({
      embeds: [new EmbedBuilder().setColor(0x38BDF8).setTitle('⏰ Your Upcoming Reminders').setDescription(lines.join('\n'))],
      flags: MessageFlags.Ephemeral
    });
  }
};
