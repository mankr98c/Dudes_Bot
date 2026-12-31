const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const db = require('../db');

function avgRating(ratings) {
  const vals = Object.values(ratings || {}).map(Number).filter(n => n >= 1 && n <= 5);
  if (vals.length === 0) return { avg: 0, count: 0 };
  return { avg: vals.reduce((a, b) => a + b, 0) / vals.length, count: vals.length };
}

async function handleShowcaseButton(interaction) {
  if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Showcase requires PostgreSQL.', flags: MessageFlags.Ephemeral });
  const [, idStr, starStr] = interaction.customId.split('_');
  const id = Number(idStr);
  const stars = Number(starStr);
  const res = await db.query('SELECT * FROM showcases WHERE id = $1 AND guild_id = $2', [id, interaction.guildId]);
  const sc = res.rows[0];
  if (!sc) return interaction.reply({ content: '⚠️ Showcase not found.', flags: MessageFlags.Ephemeral });
  if (sc.user_id === interaction.user.id) {
    return interaction.reply({ content: '😅 You cannot rate your own showcase!', flags: MessageFlags.Ephemeral });
  }
  const ratings = typeof sc.ratings === 'object' && sc.ratings ? sc.ratings : JSON.parse(sc.ratings || '{}');
  ratings[interaction.user.id] = stars;
  await db.query('UPDATE showcases SET ratings = $1 WHERE id = $2', [JSON.stringify(ratings), id]);

  const { avg, count } = avgRating(ratings);
  const embed = EmbedBuilder.from(interaction.message.embeds[0])
    .setFooter({ text: `Rating: ${avg.toFixed(1)} ⭐ (${count} vote${count === 1 ? '' : 's'}) • ID #${id}` });
  return interaction.update({ embeds: [embed] });
}

module.exports = {
  handleShowcaseButton,
  data: new SlashCommandBuilder()
    .setName('showcase')
    .setDescription('Share PC setups, skins or game builds for 1–5 ⭐ community ratings!')
    .addSubcommand(sub =>
      sub.setName('post').setDescription('Submit a setup, drip, or build screenshot')
        .addStringOption(o => o.setName('category').setDescription('Category').setRequired(true)
          .addChoices(
            { name: '🖥️ PC / Desk Setup', value: 'Setup' },
            { name: '📱 Mobile Rig', value: 'Mobile' },
            { name: '🎯 Skins / Drip', value: 'Drip' },
            { name: '✨ Character Build', value: 'Build' }
          )
        )
        .addStringOption(o => o.setName('title').setDescription('Short title').setMaxLength(80).setRequired(true))
        .addAttachmentOption(o => o.setName('image').setDescription('Screenshot or photo').setRequired(true))
    )
    .addSubcommand(sub => sub.setName('top').setDescription('Top-rated showcases leaderboard')),

  async execute(interaction) {
    if (!db.isDBReady()) return interaction.reply({ content: '⚠️ Showcase requires PostgreSQL.', flags: MessageFlags.Ephemeral });
    const sub = interaction.options.getSubcommand();

    if (sub === 'top') {
      const res = await db.query('SELECT * FROM showcases WHERE guild_id = $1 ORDER BY id DESC LIMIT 30', [interaction.guildId]);
      const ranked = res.rows.map(r => {
        const ratings = typeof r.ratings === 'object' && r.ratings ? r.ratings : JSON.parse(r.ratings || '{}');
        const st = avgRating(ratings);
        return { ...r, avg: st.avg, count: st.count };
      }).sort((a, b) => b.avg - a.avg || b.count - a.count).slice(0, 8);

      const lines = ranked.map((r, i) => `**#${i + 1}** [${r.category}] **${r.title}** by <@${r.user_id}> — **${r.avg.toFixed(1)} ⭐** (${r.count})`);
      return interaction.reply({
        embeds: [new EmbedBuilder().setColor(0xFCEE0A).setTitle('📸 Top Showcases').setDescription(lines.length ? lines.join('\n') : 'No showcases yet — run `/showcase post`!')]
      });
    }

    const cat = interaction.options.getString('category');
    const title = interaction.options.getString('title').trim();
    const img = interaction.options.getAttachment('image');
    if (!img?.contentType?.startsWith('image/')) {
      return interaction.reply({ content: '⚠️ Please attach an image file (PNG/JPG/WebP).', flags: MessageFlags.Ephemeral });
    }

    const ins = await db.query(
      `INSERT INTO showcases (channel_id, guild_id, user_id, title, category, image_url, ratings, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,'{}'::jsonb,$7) RETURNING id`,
      [interaction.channelId, interaction.guildId, interaction.user.id, title, cat, img.url, Date.now()]
    );
    const id = ins.rows[0].id;
    const embed = new EmbedBuilder()
      .setColor(0xFF0090)
      .setTitle(`📸 [${cat}] ${title}`)
      .setDescription(`Submitted by <@${interaction.user.id}> — rate it **1–5 ⭐** below!`)
      .setImage(img.url)
      .setFooter({ text: `Rating: 0.0 ⭐ (0 votes) • ID #${id}` });
    const row = new ActionRowBuilder().addComponents(
      [1, 2, 3, 4, 5].map(n =>
        new ButtonBuilder().setCustomId(`sc_${id}_${n}`).setLabel(`${n}⭐`).setStyle(n === 5 ? ButtonStyle.Success : ButtonStyle.Secondary)
      )
    );
    await interaction.reply({ embeds: [embed], components: [row] });
    const msg = await interaction.fetchReply();
    await db.query('UPDATE showcases SET message_id = $1 WHERE id = $2', [msg.id, id]);
    if (typeof msg.startThread === 'function') {
      await msg.startThread({ name: `📸 ${title.slice(0, 60)}`, autoArchiveDuration: 1440 }).catch(() => {});
    }
  }
};
