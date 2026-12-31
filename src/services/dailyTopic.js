const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const { getSettings, updateSetting, resolveChannel } = require('../utils/settings');
const { isAIEnabled, generateJSON } = require('../utils/ai');
const config = require('../config');

const FALLBACK_TOPICS = [
  { q: 'Valorant: Which rifle do you trust more in clutch rounds?', a: 'Vandal (one-tap king)', b: 'Phantom (spray & smoke)' },
  { q: 'Anime debate: How do you watch new shows?', a: 'Subbed (original VA)', b: 'Dubbed (chill watch)' },
  { q: 'Battle Royale style: How do you start the match?', a: 'Hot drop immediately', b: 'Loot quiet & rotate' },
  { q: 'Genshin Impact: What matters more on a banner?', a: 'Meta strength / Abyss', b: 'Design & favorite character' },
  { q: 'Gaming night priority: What hits harder?', a: 'Ranked grind with the squad', b: 'Chill co-op / party games' },
  { q: 'Movie Night pick: What are we watching?', a: 'Sci-fi / Action thriller', b: 'Comedy / Anime movie' }
];

const activeTopics = new Map();

function getISTDateStr() {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}-${String(ist.getUTCDate()).padStart(2, '0')}`;
}

function getISTHour() {
  return new Date(Date.now() + 5.5 * 3600 * 1000).getUTCHours();
}

function buildTopicEmbed(t) {
  const vals = Object.values(t.votes);
  const aCount = vals.filter(v => v === 0).length;
  const bCount = vals.filter(v => v === 1).length;
  const total = aCount + bCount;
  const aPct = total ? Math.round((aCount / total) * 100) : 0;
  const bPct = total ? 100 - aPct : 0;
  const bar = (pct) => {
    const f = Math.round((pct / 100) * 10);
    return '█'.repeat(f) + '░'.repeat(10 - f);
  };
  return new EmbedBuilder()
    .setColor(0xA855F7)
    .setTitle('💬 Daily Debate — Would You Rather?')
    .setDescription(
      `**${t.q}**\n\n` +
      `🅰️ **${t.a}**\n\`${bar(aPct)}\` ${aCount} (${aPct}%)\n\n` +
      `🅱️ **${t.b}**\n\`${bar(bPct)}\` ${bCount} (${bPct}%)`
    )
    .setFooter({ text: `${total} vote(s) • Drop your take in the thread below!` })
    .setTimestamp();
}

function buildTopicComponents(t) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`wyr_${t.id}_0`).setLabel(`A: ${t.a.slice(0, 40)}`).setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`wyr_${t.id}_1`).setLabel(`B: ${t.b.slice(0, 40)}`).setStyle(ButtonStyle.Danger)
    )
  ];
}

async function generateTopic() {
  if (isAIEnabled()) {
    try {
      const data = await generateJSON({
        model: config.geminiFastModel,
        prompt: `Create ONE fun, debatable "Would You Rather" or hot-take question for a Discord gaming & anime crew (Valorant, Apex, Genshin, Fortnite, Mobile Games, Anime, Movies).
Return STRICT JSON: { "q": "short question <=140 chars", "a": "option A <=40 chars", "b": "option B <=40 chars" }`,
        maxTokens: 180,
        temperature: 0.95,
        timeoutMs: 8000
      });
      if (data?.q && data?.a && data?.b) {
        return {
          q: String(data.q).slice(0, 200),
          a: String(data.a).slice(0, 45),
          b: String(data.b).slice(0, 45)
        };
      }
    } catch {}
  }
  return FALLBACK_TOPICS[Math.floor(Math.random() * FALLBACK_TOPICS.length)];
}

async function postDailyTopics(client) {
  const today = getISTDateStr();
  if (getISTHour() < 12) return;

  for (const guild of client.guilds.cache.values()) {
    try {
      const settings = await getSettings(guild.id);
      if (settings.last_wyr_date === today) continue;
      const ch = await resolveChannel(guild, 'daily_checkin_channel_id', ['general']);
      if (!ch || !ch.isTextBased()) continue;

      const pick = await generateTopic();
      const topic = { id: String(Date.now()) + Math.floor(Math.random() * 100), ...pick, votes: {} };
      activeTopics.set(topic.id, topic);

      const sent = await ch.send({
        embeds: [buildTopicEmbed(topic)],
        components: buildTopicComponents(topic)
      }).catch(() => null);
      if (sent && typeof sent.startThread === 'function') {
        await sent.startThread({ name: `💬 Daily Debate • ${today}`, autoArchiveDuration: 1440 }).catch(() => {});
      }
      await updateSetting(guild.id, 'last_wyr_date', today);
    } catch (err) {
      console.warn(`[DAILY TOPIC WARN] ${guild.name}:`, err.message);
    }
  }
}

async function handleTopicButton(interaction) {
  const [, id, choiceStr] = interaction.customId.split('_');
  const topic = activeTopics.get(id);
  if (!topic) {
    return interaction.reply({ content: '⌛ This daily debate has expired (bot restarted).', flags: MessageFlags.Ephemeral }).catch(() => {});
  }
  topic.votes[interaction.user.id] = Number(choiceStr);
  return interaction.update({ embeds: [buildTopicEmbed(topic)], components: buildTopicComponents(topic) });
}

module.exports = { postDailyTopics, handleTopicButton };
