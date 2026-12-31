const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const db = require('../db');

const entranceCooldowns = new Map();

async function maybeSendEntrance(channel, member) {
  if (!channel || !member || member.user?.bot || !db.isDBReady()) return;
  const key = `${member.guild.id}:${member.id}`;
  const last = entranceCooldowns.get(key) || 0;
  if (Date.now() - last < 2 * 60 * 1000) return;

  const res = await db.query(
    'SELECT message, enabled FROM vc_entrances WHERE guild_id = $1 AND user_id = $2',
    [member.guild.id, member.id]
  );
  const row = res.rows[0];
  if (!row || !row.enabled || !row.message) return;

  entranceCooldowns.set(key, Date.now());
  const text = row.message.replace(/\{user\}/gi, `<@${member.id}>`).replace(/\{name\}/gi, member.displayName || member.user.username);
  await channel.send({ content: text, allowedMentions: { users: [member.id] } }).catch(() => {});
}

module.exports = {
  maybeSendEntrance,
  data: new SlashCommandBuilder()
    .setName('entrance')
    .setDescription('Custom opt-in jack-in banner posted inside VC chat when you join!')
    .addSubcommand(sub =>
      sub.setName('set').setDescription('Set your custom VC entrance line')
        .addStringOption(o => o.setName('text').setDescription('Use {name} or {user} (max 100 chars)').setMaxLength(100).setRequired(true))
    )
    .addSubcommand(sub => sub.setName('off').setDescription('Disable your custom VC entrance line'))
    .addSubcommand(sub => sub.setName('preview').setDescription('Preview your current entrance line')),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Entrance lines require PostgreSQL.', flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    const { guildId, user, member } = interaction;

    if (sub === 'set') {
      const text = interaction.options.getString('text').trim();
      await db.query(
        `INSERT INTO vc_entrances (guild_id, user_id, message, enabled)
         VALUES ($1,$2,$3,TRUE)
         ON CONFLICT (guild_id, user_id)
         DO UPDATE SET message = EXCLUDED.message, enabled = TRUE`,
        [guildId, user.id, text]
      );
      const preview = text.replace(/\{user\}/gi, user.username).replace(/\{name\}/gi, member?.displayName || user.username);
      return interaction.reply({
        content: `⚡ Saved your VC entrance banner (2m cooldown):\n> ${preview}`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === 'off') {
      await db.query('UPDATE vc_entrances SET enabled = FALSE WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
      return interaction.reply({ content: '🔇 Disabled your VC entrance line.', flags: MessageFlags.Ephemeral });
    }

    const res = await db.query('SELECT message, enabled FROM vc_entrances WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
    const row = res.rows[0];
    if (!row || !row.enabled) {
      return interaction.reply({ content: 'No active entrance line yet! Set one with `/entrance set`.', flags: MessageFlags.Ephemeral });
    }
    const preview = row.message.replace(/\{user\}/gi, user.username).replace(/\{name\}/gi, member?.displayName || user.username);
    return interaction.reply({ content: `⚡ Current entrance banner:\n> ${preview}`, flags: MessageFlags.Ephemeral });
  }
};
