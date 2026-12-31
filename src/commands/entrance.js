const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags
} = require('discord.js');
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

async function buildEntrancePayload(guildId, user, member) {
  const res = await db.query('SELECT message, enabled FROM vc_entrances WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
  const row = res.rows[0];
  const enabled = Boolean(row?.enabled);
  const preview = row?.message
    ? row.message.replace(/\{user\}/gi, `<@${user.id}>`).replace(/\{name\}/gi, member?.displayName || user.username)
    : '*Not set yet — tap **✏️ Edit Line** to create one!*';

  const embed = new EmbedBuilder()
    .setColor(enabled ? 0x05FFA1 : 0x64748B)
    .setTitle('⚡ VC Jack-In Entrance Banner')
    .setDescription(
      `Status: ${enabled ? '🟢 **ON**' : '⚫ **OFF**'} *(2-min cooldown)*\n\n` +
      `**Preview:**\n> ${preview}`
    )
    .setFooter({ text: 'Use {name} or {user} inside your custom entrance line!' });

  const rowBtns = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ent_edit').setLabel('Edit Line').setEmoji('✏️').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('ent_toggle').setLabel(enabled ? 'Turn OFF' : 'Turn ON').setEmoji(enabled ? '🔇' : '🔊').setStyle(enabled ? ButtonStyle.Danger : ButtonStyle.Success),
    new ButtonBuilder().setCustomId('ent_test').setLabel('Test Banner').setEmoji('⚡').setStyle(ButtonStyle.Secondary).setDisabled(!row?.message)
  );
  return { embeds: [embed], components: [rowBtns] };
}

async function handleEntranceButton(interaction) {
  if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Entrance lines require PostgreSQL.', flags: MessageFlags.Ephemeral });
  const { customId, guildId, user, member } = interaction;

  if (customId === 'ent_edit') {
    const res = await db.query('SELECT message FROM vc_entrances WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
    const modal = new ModalBuilder().setCustomId('entmodal_set').setTitle('Set VC Entrance Banner').addComponents(
      new ActionRowBuilder().addComponents(
        new TextInputBuilder()
          .setCustomId('line')
          .setLabel('Use {name} or {user} (max 100 chars)')
          .setStyle(TextInputStyle.Short)
          .setMaxLength(100)
          .setRequired(true)
          .setValue(res.rows[0]?.message || '// {name} just jacked into comms!')
      )
    );
    return interaction.showModal(modal);
  }

  if (customId === 'ent_toggle') {
    const res = await db.query('SELECT message, enabled FROM vc_entrances WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
    if (!res.rows[0]?.message) {
      return interaction.reply({ content: 'Tap **✏️ Edit Line** first to set your entrance message!', flags: MessageFlags.Ephemeral });
    }
    const next = !res.rows[0].enabled;
    await db.query('UPDATE vc_entrances SET enabled = $1 WHERE guild_id = $2 AND user_id = $3', [next, guildId, user.id]);
    const payload = await buildEntrancePayload(guildId, user, member);
    return interaction.update(payload);
  }

  if (customId === 'ent_test') {
    const res = await db.query('SELECT message FROM vc_entrances WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
    const text = (res.rows[0]?.message || '// {name} jacked in!')
      .replace(/\{user\}/gi, `<@${user.id}>`)
      .replace(/\{name\}/gi, member?.displayName || user.username);
    return interaction.reply({ content: `⚡ **Preview:** ${text}`, flags: MessageFlags.Ephemeral });
  }
}

async function handleEntranceModal(interaction) {
  const text = interaction.fields.getTextInputValue('line').trim();
  await db.query(
    `INSERT INTO vc_entrances (guild_id, user_id, message, enabled)
     VALUES ($1,$2,$3,TRUE)
     ON CONFLICT (guild_id, user_id) DO UPDATE SET message = EXCLUDED.message, enabled = TRUE`,
    [interaction.guildId, interaction.user.id, text]
  );
  const payload = await buildEntrancePayload(interaction.guildId, interaction.user, interaction.member);
  return interaction.reply({ content: '✅ Saved & enabled your VC entrance banner!', ...payload, flags: MessageFlags.Ephemeral });
}

module.exports = {
  maybeSendEntrance,
  buildEntrancePayload,
  handleEntranceButton,
  handleEntranceModal,
  data: new SlashCommandBuilder()
    .setName('entrance')
    .setDescription('Interactive custom VC jack-in entrance banner!')
    .addSubcommand(sub =>
      sub.setName('set').setDescription('Set your custom VC entrance line')
        .addStringOption(o => o.setName('text').setDescription('Use {name} or {user} (max 100 chars)').setMaxLength(100).setRequired(true))
    )
    .addSubcommand(sub => sub.setName('off').setDescription('Disable your custom VC entrance line'))
    .addSubcommand(sub => sub.setName('preview').setDescription('Open interactive entrance banner controls')),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Entrance lines require PostgreSQL.', flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    const { guildId, user, member } = interaction;

    if (sub === 'set') {
      const text = interaction.options.getString('text').trim();
      await db.query(
        `INSERT INTO vc_entrances (guild_id, user_id, message, enabled)
         VALUES ($1,$2,$3,TRUE)
         ON CONFLICT (guild_id, user_id) DO UPDATE SET message = EXCLUDED.message, enabled = TRUE`,
        [guildId, user.id, text]
      );
    } else if (sub === 'off') {
      await db.query('UPDATE vc_entrances SET enabled = FALSE WHERE guild_id = $1 AND user_id = $2', [guildId, user.id]);
    }

    const payload = await buildEntrancePayload(guildId, user, member);
    return interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  }
};
