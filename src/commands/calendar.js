const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  PermissionFlagsBits,
  MessageFlags
} = require('discord.js');
const db = require('../db');

function parseWhen(str) {
  const iso = Date.parse(str);
  if (!Number.isNaN(iso)) return iso;
  const m = str.trim().match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})$/);
  if (m) {
    const [, y, mo, d, h, mi] = m;
    return Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi)) - 5.5 * 3600 * 1000;
  }
  return null;
}

async function buildCalendarPayload(guildId) {
  const res = await db.query(
    'SELECT * FROM calendar_events WHERE guild_id = $1 AND starts_at > $2 ORDER BY starts_at ASC LIMIT 5',
    [guildId, Date.now()]
  );
  const lines = res.rows.map(e => {
    const unix = Math.floor(Number(e.starts_at) / 1000);
    return `**#${e.id} [${e.game}] ${e.title}**\n⏳ <t:${unix}:F> (<t:${unix}:R>)${e.notes ? `\n> ${e.notes}` : ''}`;
  });

  const embed = new EmbedBuilder()
    .setColor(0x00F0FF)
    .setTitle('🗓️ Patch & Event Countdown Board')
    .setDescription(lines.length ? lines.join('\n\n') : '*No custom countdowns yet — staff can tap **➕ Add Countdown** below!*')
    .addFields({
      name: '⏰ Daily Reset Reference',
      value: '• **Genshin Asia:** Daily `01:30 IST` • Weekly Mon `01:30 IST`\n• **Valorant / Apex / Fortnite:** Tracked live in `#📡┃NET-BROADCASTS`!'
    })
    .setFooter({ text: 'Tap a Remind button for a 30-min ping!' });

  const components = [];
  if (res.rows.length) {
    components.push(
      new ActionRowBuilder().addComponents(
        res.rows.slice(0, 5).map(e =>
          new ButtonBuilder().setCustomId(`cal_rem_${e.id}`).setLabel(`Remind #${e.id}`).setEmoji('⏰').setStyle(ButtonStyle.Primary)
        )
      )
    );
  }
  components.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('cal_add').setLabel('Add Countdown').setEmoji('➕').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId('cal_refresh').setLabel('Refresh').setEmoji('🔄').setStyle(ButtonStyle.Secondary)
    )
  );
  return { embeds: [embed], components };
}

async function handleCalendarButton(interaction) {
  if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Calendar requires PostgreSQL.', flags: MessageFlags.Ephemeral });

  if (interaction.customId === 'cal_refresh') {
    const payload = await buildCalendarPayload(interaction.guildId);
    return interaction.update(payload);
  }

  if (interaction.customId === 'cal_add') {
    const isStaff = interaction.memberPermissions?.has(PermissionFlagsBits.ManageEvents) || interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
    if (!isStaff) {
      return interaction.reply({ content: '⚠️ Only staff can add calendar countdowns.', flags: MessageFlags.Ephemeral });
    }
    const modal = new ModalBuilder().setCustomId('calmodal_add').setTitle('Add Patch / Event Countdown').addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('game').setLabel('Game / Category').setStyle(TextInputStyle.Short).setMaxLength(32).setRequired(true).setPlaceholder('Valorant, Apex, Genshin, Movie...')),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Title').setStyle(TextInputStyle.Short).setMaxLength(80).setRequired(true).setPlaceholder('e.g. Valorant Act Launch')),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('when').setLabel('Date & Time in IST (YYYY-MM-DD HH:MM)').setStyle(TextInputStyle.Short).setMaxLength(30).setRequired(true).setPlaceholder('2027-01-10 18:30')),
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('notes').setLabel('Optional notes').setStyle(TextInputStyle.Short).setMaxLength(160).setRequired(false))
    );
    return interaction.showModal(modal);
  }

  const id = Number(interaction.customId.replace('cal_rem_', ''));
  const res = await db.query('SELECT * FROM calendar_events WHERE id = $1 AND guild_id = $2', [id, interaction.guildId]);
  const ev = res.rows[0];
  if (!ev) return interaction.reply({ content: '⌛ Event not found.', flags: MessageFlags.Ephemeral });

  const remindAt = Math.max(Date.now() + 10000, Number(ev.starts_at) - 30 * 60 * 1000);
  await db.query(
    `INSERT INTO reminders (guild_id, channel_id, user_id, message, remind_at, sent, created_at)
     VALUES ($1,$2,$3,$4,$5,FALSE,$6)`,
    [interaction.guildId, interaction.channelId, interaction.user.id, `🗓️ [${ev.game}] **${ev.title}** starts in ~30 min!`, remindAt, Date.now()]
  );
  return interaction.reply({
    content: `⏰ Reminder set! I'll ping you <t:${Math.floor(remindAt / 1000)}:R> before **${ev.title}**.`,
    flags: MessageFlags.Ephemeral
  });
}

async function handleCalendarModal(interaction) {
  const game = interaction.fields.getTextInputValue('game').trim().slice(0, 32);
  const title = interaction.fields.getTextInputValue('title').trim().slice(0, 80);
  const whenMs = parseWhen(interaction.fields.getTextInputValue('when').trim());
  const notes = interaction.fields.getTextInputValue('notes')?.trim() || null;
  if (!whenMs || whenMs < Date.now()) {
    return interaction.reply({ content: '⚠️ Use a future IST date like `2027-01-10 18:30`.', flags: MessageFlags.Ephemeral });
  }
  await db.query(
    `INSERT INTO calendar_events (guild_id, title, game, starts_at, notes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [interaction.guildId, title, game, whenMs, notes, interaction.user.id]
  );
  const payload = await buildCalendarPayload(interaction.guildId);
  return interaction.reply({
    content: `✅ Added **[${game}] ${title}** — <t:${Math.floor(whenMs / 1000)}:R>!`,
    ...payload
  });
}

module.exports = {
  buildCalendarPayload,
  handleCalendarButton,
  handleCalendarModal,
  data: new SlashCommandBuilder()
    .setName('calendar')
    .setDescription('Interactive countdown board for patch days, resets & events')
    .addSubcommand(sub => sub.setName('view').setDescription('Open the live countdown board with Remind & Add buttons'))
    .addSubcommand(sub =>
      sub.setName('add').setDescription('Add a patch/season/event countdown (Staff)')
        .addStringOption(o => o.setName('game').setDescription('Game or category').setRequired(true))
        .addStringOption(o => o.setName('title').setDescription('Countdown title').setRequired(true))
        .addStringOption(o => o.setName('when').setDescription('Date/time in IST: YYYY-MM-DD HH:MM').setRequired(true))
        .addStringOption(o => o.setName('notes').setDescription('Optional details').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('remove').setDescription('Remove a countdown by ID (Staff)')
        .addIntegerOption(o => o.setName('id').setDescription('Countdown ID').setRequired(true))
    ),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Calendar requires PostgreSQL.', flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    const { guildId } = interaction;

    if (sub === 'add') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageEvents) && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ content: '⚠️ Only staff can add calendar countdowns.', flags: MessageFlags.Ephemeral });
      }
      const game = interaction.options.getString('game').slice(0, 32);
      const title = interaction.options.getString('title').slice(0, 80);
      const whenMs = parseWhen(interaction.options.getString('when'));
      if (!whenMs || whenMs < Date.now()) {
        return interaction.reply({ content: '⚠️ Provide a future IST date like `2027-01-10 18:30`.', flags: MessageFlags.Ephemeral });
      }
      const notes = interaction.options.getString('notes') || null;
      const ins = await db.query(
        `INSERT INTO calendar_events (guild_id, title, game, starts_at, notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [guildId, title, game, whenMs, notes, interaction.user.id]
      );
      return interaction.reply({
        content: `🗓️ Added **#${ins.rows[0].id} [${game}] ${title}** — <t:${Math.floor(whenMs / 1000)}:F> (<t:${Math.floor(whenMs / 1000)}:R>)`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === 'remove') {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageEvents) && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ content: '⚠️ Only staff can remove calendar countdowns.', flags: MessageFlags.Ephemeral });
      }
      const id = interaction.options.getInteger('id');
      const r = await db.query('DELETE FROM calendar_events WHERE id = $1 AND guild_id = $2', [id, guildId]);
      return interaction.reply({ content: r.rowCount ? `🗑️ Removed countdown **#${id}**.` : `⚠️ Countdown **#${id}** not found.`, flags: MessageFlags.Ephemeral });
    }

    const payload = await buildCalendarPayload(guildId);
    return interaction.reply(payload);
  }
};
