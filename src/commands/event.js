const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const db = require('../db');
const config = require('../config');
const { findRole } = require('../utils/roleHelper');

const activeEvents = new Map();

const CATEGORY_META = {
  'Movie Night': { emoji: '🍿', color: 0xEAB308, roleKey: 'role_movies' },
  'Anime Lounge': { emoji: '⛩️', color: 0xA855F7, roleKey: 'role_anime' },
  'Gaming': { emoji: '🎮', color: 0x5865F2, roleKey: 'role_notifications' },
  'Custom': { emoji: '📅', color: 0x22C55E, roleKey: null }
};

function formatUserList(ids) {
  if (!ids || ids.length === 0) return '_None yet_';
  const shown = ids.slice(0, 15).map(id => `<@${id}>`).join(', ');
  return ids.length > 15 ? `${shown} (+${ids.length - 15} more)` : shown;
}

function buildEventEmbed(ev) {
  const meta = CATEGORY_META[ev.category] || CATEGORY_META.Custom;
  const startsUnix = Math.floor(ev.startsAt / 1000);

  return new EmbedBuilder()
    .setColor(meta.color)
    .setTitle(`${meta.emoji} ${ev.title}`)
    .setDescription(
      `${ev.note || 'Join us for the session!'}\n\n` +
      `🕒 **When:** <t:${startsUnix}:F> (<t:${startsUnix}:R>)\n` +
      `👑 **Host:** <@${ev.hostId}>`
    )
    .addFields(
      { name: `✅ Going (${ev.going.length})`, value: formatUserList(ev.going), inline: true },
      { name: `🤔 Maybe (${ev.maybe.length})`, value: formatUserList(ev.maybe), inline: true },
      { name: `❌ Can't (${ev.cant.length})`, value: formatUserList(ev.cant), inline: true }
    )
    .setFooter({ text: `${ev.category} • Reminder pings 15 min before start` })
    .setTimestamp();
}

function buildEventComponents(disabled = false) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('event_going')
        .setLabel('Going')
        .setEmoji('✅')
        .setStyle(ButtonStyle.Success)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId('event_maybe')
        .setLabel('Maybe')
        .setEmoji('🤔')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId('event_cant')
        .setLabel("Can't")
        .setEmoji('❌')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled)
    )
  ];
}

async function saveEvent(ev) {
  activeEvents.set(ev.messageId, ev);
  if (db.isDBReady()) {
    await db.query(
      `INSERT INTO events
        (message_id, channel_id, guild_id, host_id, title, category, note, starts_at, going, maybe, cant, reminded, started, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10::jsonb,$11::jsonb,$12,$13,$14)
       ON CONFLICT (message_id)
       DO UPDATE SET
         going = EXCLUDED.going,
         maybe = EXCLUDED.maybe,
         cant = EXCLUDED.cant,
         reminded = EXCLUDED.reminded,
         started = EXCLUDED.started`,
      [
        ev.messageId,
        ev.channelId,
        ev.guildId,
        ev.hostId,
        ev.title,
        ev.category,
        ev.note,
        ev.startsAt,
        JSON.stringify(ev.going),
        JSON.stringify(ev.maybe),
        JSON.stringify(ev.cant),
        Boolean(ev.reminded),
        Boolean(ev.started),
        ev.createdAt || Date.now()
      ]
    ).catch(err => console.error('[EVENT DB ERROR]', err.message));
  }
}

async function getEvent(messageId) {
  if (activeEvents.has(messageId)) return activeEvents.get(messageId);
  if (db.isDBReady()) {
    const res = await db.query('SELECT * FROM events WHERE message_id = $1', [messageId]);
    const row = res.rows[0];
    if (row) {
      const ev = {
        messageId: row.message_id,
        channelId: row.channel_id,
        guildId: row.guild_id,
        hostId: row.host_id,
        title: row.title,
        category: row.category,
        note: row.note,
        startsAt: Number(row.starts_at),
        going: Array.isArray(row.going) ? row.going : JSON.parse(row.going || '[]'),
        maybe: Array.isArray(row.maybe) ? row.maybe : JSON.parse(row.maybe || '[]'),
        cant: Array.isArray(row.cant) ? row.cant : JSON.parse(row.cant || '[]'),
        reminded: Boolean(row.reminded),
        started: Boolean(row.started),
        createdAt: Number(row.created_at)
      };
      activeEvents.set(messageId, ev);
      return ev;
    }
  }
  return null;
}

async function handleEventButton(interaction) {
  const ev = await getEvent(interaction.message.id);
  if (!ev) {
    return interaction.reply({
      content: '⚠️ This event has expired or could not be found.',
      flags: MessageFlags.Ephemeral
    });
  }

  const userId = interaction.user.id;
  const choice = interaction.customId.replace('event_', ''); // going | maybe | cant

  ev.going = ev.going.filter(id => id !== userId);
  ev.maybe = ev.maybe.filter(id => id !== userId);
  ev.cant = ev.cant.filter(id => id !== userId);

  if (choice === 'going') ev.going.push(userId);
  if (choice === 'maybe') ev.maybe.push(userId);
  if (choice === 'cant') ev.cant.push(userId);

  await saveEvent(ev);
  return interaction.update({
    embeds: [buildEventEmbed(ev)],
    components: buildEventComponents(ev.started)
  });
}

module.exports = {
  activeEvents,
  buildEventEmbed,
  buildEventComponents,
  saveEvent,
  getEvent,
  handleEventButton,
  data: new SlashCommandBuilder()
    .setName('event')
    .setDescription('Schedule a Movie Night, Anime Watchparty, or Gaming Event with RSVPs')
    .addStringOption(opt =>
      opt.setName('title').setDescription('Event title (e.g. Interstellar Watchparty)').setRequired(true)
    )
    .addStringOption(opt =>
      opt
        .setName('category')
        .setDescription('Event category')
        .setRequired(true)
        .addChoices(
          { name: '🍿 Movie Night', value: 'Movie Night' },
          { name: '⛩️ Anime Lounge', value: 'Anime Lounge' },
          { name: '🎮 Gaming Session', value: 'Gaming' },
          { name: '📅 Custom', value: 'Custom' }
        )
    )
    .addIntegerOption(opt =>
      opt
        .setName('in_minutes')
        .setDescription('Starts in how many minutes from now? (e.g. 60 = 1 hr, 1440 = tomorrow)')
        .setRequired(true)
        .setMinValue(5)
        .setMaxValue(10080)
    )
    .addStringOption(opt =>
      opt.setName('note').setDescription('Optional details (stream link, game mode, etc.)').setRequired(false)
    )
    .addBooleanOption(opt =>
      opt.setName('ping').setDescription('Ping the matching role? (default: true)').setRequired(false)
    ),

  async execute(interaction) {
    const title = interaction.options.getString('title');
    const category = interaction.options.getString('category');
    const inMinutes = interaction.options.getInteger('in_minutes');
    const note = interaction.options.getString('note') || '';
    const shouldPing = interaction.options.getBoolean('ping') ?? true;

    const meta = CATEGORY_META[category] || CATEGORY_META.Custom;
    let pingText = '';
    let allowedRoles = [];
    if (shouldPing && meta.roleKey && config.roles[meta.roleKey]) {
      const role = await findRole(interaction.guild, config.roles[meta.roleKey], { refresh: false });
      if (role) {
        pingText = `${role} — New **${category}** scheduled!`;
        allowedRoles = [role.id];
      }
    }

    const now = Date.now();
    const ev = {
      messageId: null,
      channelId: interaction.channelId,
      guildId: interaction.guildId,
      hostId: interaction.user.id,
      title,
      category,
      note,
      startsAt: now + inMinutes * 60 * 1000,
      going: [interaction.user.id],
      maybe: [],
      cant: [],
      reminded: inMinutes <= 15, // Avoid immediate reminder spam for short events
      started: false,
      createdAt: now
    };

    await interaction.reply({
      content: pingText || undefined,
      embeds: [buildEventEmbed(ev)],
      components: buildEventComponents(false),
      allowedMentions: { roles: allowedRoles }
    });
    const msg = await interaction.fetchReply();

    ev.messageId = msg.id;
    await saveEvent(ev);
  }
};
