const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
  MessageFlags
} = require('discord.js');
const db = require('../db');
const { renderTierListPng } = require('../utils/extraCards');

const TIERS = ['S', 'A', 'B', 'C', 'D'];
const SCORE = { S: 5, A: 4, B: 3, C: 2, D: 1 };
const FROM_SCORE = (avg) => (avg >= 4.5 ? 'S' : avg >= 3.5 ? 'A' : avg >= 2.5 ? 'B' : avg >= 1.5 ? 'C' : 'D');

const topicSessions = new Map(); // id -> { topic, item }

async function renderCommunityTierList(guildId, topic) {
  const res = await db.query(
    'SELECT item_name, tier FROM tier_votes WHERE guild_id = $1 AND LOWER(topic) = LOWER($2)',
    [guildId, topic]
  );
  const byItem = new Map();
  for (const r of res.rows) {
    if (!byItem.has(r.item_name)) byItem.set(r.item_name, []);
    byItem.get(r.item_name).push(SCORE[r.tier] || 3);
  }
  const tiers = { S: [], A: [], B: [], C: [], D: [] };
  for (const [item, scores] of byItem) {
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    tiers[FROM_SCORE(avg)].push(item);
  }
  return { png: await renderTierListPng({ topic, tiers }), totalVotes: res.rows.length, items: byItem.size };
}

async function handleTierListButton(interaction) {
  if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Tier lists require PostgreSQL.', flags: MessageFlags.Ephemeral });
  const [, id, tier] = interaction.customId.split('_');
  const sess = topicSessions.get(id);
  if (!sess) return interaction.reply({ content: '⌛ Vote session expired — run `/tierlist vote` again!', flags: MessageFlags.Ephemeral });

  await db.query(
    `INSERT INTO tier_votes (guild_id, topic, item_name, user_id, tier)
     VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (guild_id, topic, item_name, user_id)
     DO UPDATE SET tier = EXCLUDED.tier`,
    [interaction.guildId, sess.topic, sess.item, interaction.user.id, tier]
  );

  const res = await db.query(
    'SELECT tier, COUNT(*)::int AS cnt FROM tier_votes WHERE guild_id = $1 AND LOWER(topic) = LOWER($2) AND item_name = $3 GROUP BY tier',
    [interaction.guildId, sess.topic, sess.item]
  );
  const counts = Object.fromEntries(res.rows.map(r => [r.tier, r.cnt]));
  const summary = TIERS.map(t => `**${t}:** ${counts[t] || 0}`).join('  •  ');
  await interaction.update({
    embeds: [
      new EmbedBuilder()
        .setColor(0xFCEE0A)
        .setTitle(`🖼️ Tier Vote — ${sess.topic}`)
        .setDescription(`Rate **${sess.item}**!\n\n${summary}`)
        .setFooter({ text: 'Run /tierlist render to generate the Cyberpunk PNG!' })
    ]
  });
}

module.exports = {
  handleTierListButton,
  data: new SlashCommandBuilder()
    .setName('tierlist')
    .setDescription('Collaborative S/A/B/C/D tier list rendered as a Cyberpunk PNG!')
    .addSubcommand(sub =>
      sub.setName('vote').setDescription('Open S/A/B/C/D voting buttons for an item')
        .addStringOption(o => o.setName('topic').setDescription('Tier list topic (e.g. Valorant Agents)').setRequired(true))
        .addStringOption(o => o.setName('item').setDescription('Item name (e.g. Jett)').setRequired(true))
    )
    .addSubcommand(sub =>
      sub.setName('render').setDescription('Render the community’s Cyberpunk PNG tier list')
        .addStringOption(o => o.setName('topic').setDescription('Tier list topic to render').setRequired(true))
    ),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Tier lists require PostgreSQL.', flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();
    const topic = interaction.options.getString('topic').trim().slice(0, 32);

    if (sub === 'render') {
      await interaction.deferReply();
      const { png, totalVotes, items } = await renderCommunityTierList(interaction.guildId, topic);
      if (totalVotes === 0) {
        return interaction.editReply({ content: `No votes yet for **${topic}**! Start one with \`/tierlist vote\`.` });
      }
      return interaction.editReply({
        content: `🖼️ **${topic}** (${items} item(s), ${totalVotes} vote(s))`,
        files: [new AttachmentBuilder(png, { name: 'tierlist.png' })]
      });
    }

    const item = interaction.options.getString('item').trim().slice(0, 18);
    const id = String(Date.now()) + Math.floor(Math.random() * 100);
    topicSessions.set(id, { topic, item });

    const row = new ActionRowBuilder().addComponents(
      TIERS.map(t =>
        new ButtonBuilder()
          .setCustomId(`tl_${id}_${t}`)
          .setLabel(t)
          .setStyle(t === 'S' ? ButtonStyle.Danger : t === 'A' ? ButtonStyle.Primary : t === 'B' ? ButtonStyle.Success : ButtonStyle.Secondary)
      )
    );
    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xFCEE0A)
          .setTitle(`🖼️ Tier Vote — ${topic}`)
          .setDescription(`Tap a tier below to rate **${item}**!`)
          .setFooter({ text: 'Run /tierlist render to generate the Cyberpunk PNG!' })
      ],
      components: [row]
    });
  }
};
