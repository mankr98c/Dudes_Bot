const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const db = require('../db');

const activePolls = new Map();
const NUM_EMOJIS = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];

function buildPollEmbed(poll) {
  const counts = poll.options.map(() => 0);
  const voters = Object.values(poll.votes || {});
  for (const choiceIdx of voters) {
    if (counts[choiceIdx] !== undefined) counts[choiceIdx]++;
  }
  const total = voters.length;

  const lines = poll.options.map((label, idx) => {
    const count = counts[idx];
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    const filled = total > 0 ? Math.round((count / total) * 10) : 0;
    const bar = '🟦'.repeat(filled) + '⬜'.repeat(10 - filled);
    return `${NUM_EMOJIS[idx]} **${label}**\n${bar} \`${pct}%\` (${count} vote${count === 1 ? '' : 's'})`;
  });

  const statusLine = poll.closed
    ? '🔒 **Poll closed**'
    : poll.endsAt
      ? `Closes <t:${Math.floor(poll.endsAt / 1000)}:R>`
      : 'Open poll';

  return new EmbedBuilder()
    .setColor(poll.closed ? 0x64748B : 0x5865F2)
    .setTitle(`📊 ${poll.question}`)
    .setDescription(`${lines.join('\n\n')}\n\n${statusLine} • Total votes: **${total}**`)
    .setFooter({ text: `Created by poll host • ID ${poll.authorId}` })
    .setTimestamp();
}

function buildPollComponents(poll) {
  const row = new ActionRowBuilder();
  poll.options.forEach((label, idx) => {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`poll_vote_${idx}`)
        .setLabel(label.slice(0, 75))
        .setEmoji(NUM_EMOJIS[idx])
        .setStyle(ButtonStyle.Primary)
        .setDisabled(Boolean(poll.closed))
    );
  });
  return [row];
}

async function savePoll(poll) {
  activePolls.set(poll.messageId, poll);
  if (db.isDBReady()) {
    await db.query(
      `INSERT INTO polls (message_id, channel_id, guild_id, author_id, question, options, votes, ends_at, closed, created_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10)
       ON CONFLICT (message_id)
       DO UPDATE SET votes = EXCLUDED.votes, closed = EXCLUDED.closed`,
      [
        poll.messageId,
        poll.channelId,
        poll.guildId,
        poll.authorId,
        poll.question,
        JSON.stringify(poll.options),
        JSON.stringify(poll.votes),
        poll.endsAt || null,
        Boolean(poll.closed),
        poll.createdAt || Date.now()
      ]
    ).catch(err => console.error('[POLL DB ERROR]', err.message));
  }
}

async function getPoll(messageId) {
  if (activePolls.has(messageId)) return activePolls.get(messageId);
  if (db.isDBReady()) {
    const res = await db.query('SELECT * FROM polls WHERE message_id = $1', [messageId]);
    const row = res.rows[0];
    if (row) {
      const poll = {
        messageId: row.message_id,
        channelId: row.channel_id,
        guildId: row.guild_id,
        authorId: row.author_id,
        question: row.question,
        options: Array.isArray(row.options) ? row.options : JSON.parse(row.options || '[]'),
        votes: typeof row.votes === 'object' && row.votes !== null ? row.votes : JSON.parse(row.votes || '{}'),
        endsAt: row.ends_at ? Number(row.ends_at) : null,
        closed: Boolean(row.closed),
        createdAt: Number(row.created_at)
      };
      activePolls.set(messageId, poll);
      return poll;
    }
  }
  return null;
}

async function handlePollButton(interaction) {
  const poll = await getPoll(interaction.message.id);
  if (!poll) {
    return interaction.reply({
      content: '⚠️ This poll could not be found.',
      flags: MessageFlags.Ephemeral
    });
  }
  if (poll.closed) {
    return interaction.reply({
      content: '🔒 This poll is already closed.',
      flags: MessageFlags.Ephemeral
    });
  }

  const idx = parseInt(interaction.customId.replace('poll_vote_', ''), 10);
  if (Number.isNaN(idx) || idx < 0 || idx >= poll.options.length) return;

  poll.votes[interaction.user.id] = idx;
  await savePoll(poll);

  return interaction.update({
    embeds: [buildPollEmbed(poll)],
    components: buildPollComponents(poll)
  });
}

module.exports = {
  activePolls,
  buildPollEmbed,
  buildPollComponents,
  savePoll,
  getPoll,
  handlePollButton,
  data: new SlashCommandBuilder()
    .setName('poll')
    .setDescription('Create an interactive button poll (up to 5 options)')
    .addStringOption(opt =>
      opt.setName('question').setDescription('What are we voting on?').setRequired(true)
    )
    .addStringOption(opt =>
      opt
        .setName('options')
        .setDescription('Separate 2–5 options with | (e.g. Valorant | Apex | Fortnite)')
        .setRequired(true)
    )
    .addIntegerOption(opt =>
      opt
        .setName('duration_minutes')
        .setDescription('Auto-close poll after X minutes (optional, max 10080)')
        .setRequired(false)
        .setMinValue(1)
        .setMaxValue(10080)
    ),

  async execute(interaction) {
    const question = interaction.options.getString('question').trim();
    const rawOptions = interaction.options.getString('options');
    const durationMinutes = interaction.options.getInteger('duration_minutes');

    const options = rawOptions
      .split('|')
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, 5);

    if (options.length < 2) {
      return interaction.reply({
        content: '⚠️ Please provide at least **2** options separated by `|` (e.g. `Valorant | Apex | Fortnite`).',
        flags: MessageFlags.Ephemeral
      });
    }

    const now = Date.now();
    const poll = {
      messageId: null,
      channelId: interaction.channelId,
      guildId: interaction.guildId,
      authorId: interaction.user.id,
      question,
      options,
      votes: {},
      endsAt: durationMinutes ? now + durationMinutes * 60 * 1000 : null,
      closed: false,
      createdAt: now
    };

    await interaction.reply({
      embeds: [buildPollEmbed(poll)],
      components: buildPollComponents(poll)
    });
    const msg = await interaction.fetchReply();

    poll.messageId = msg.id;
    await savePoll(poll);
  }
};
