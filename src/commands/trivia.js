const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');
const { addCoins } = require('../utils/economyHelper');
const { awardXP } = require('../utils/xp');
const { isAIEnabled, generateJSON } = require('../utils/ai');
const { trackQuestProgress } = require('../utils/quests');
const config = require('../config');

const activeTrivia = new Map();

const QUESTIONS = [
  { q: 'Which Valorant map introduced the first three-site bomb layout?', options: ['Haven', 'Split', 'Bind', 'Ascent'], ans: 0, cat: 'Valorant' },
  { q: 'Which Valorant agent uses the ultimate "Orbital Strike"?', options: ['Viper', 'Brimstone', 'Omen', 'Breach'], ans: 1, cat: 'Valorant' },
  { q: 'In Apex Legends, who is the original leader of the Apex Games?', options: ['Kuben Blisk', 'Revenant', 'Ash', 'Caustic'], ans: 0, cat: 'Apex' },
  { q: 'Which Apex Legend deploys the "Black Market Boutique"?', options: ['Valkyrie', 'Wattson', 'Loba', 'Rampart'], ans: 2, cat: 'Apex' },
  { q: 'In Genshin Impact, how many minutes does it take to recharge 1 Original Resin?', options: ['5 min', '6 min', '8 min', '10 min'], ans: 2, cat: 'Genshin' },
  { q: 'What is the maximum Original Resin cap in Genshin Impact?', options: ['160', '180', '200', '240'], ans: 2, cat: 'Genshin' },
  { q: 'Which Fortnite mode removes building mechanics completely?', options: ['Zero Build', 'Arena', 'Creative', 'Save the World'], ans: 0, cat: 'Fortnite' },
  { q: 'Which anime features Sung Jin-Woo as the main protagonist?', options: ['Jujutsu Kaisen', 'Solo Leveling', 'Bleach', 'Chainsaw Man'], ans: 1, cat: 'Anime' },
  { q: 'In Attack on Titan, what is the name of the wall closest to the outside?', options: ['Wall Sina', 'Wall Rose', 'Wall Maria', 'Wall Paradis'], ans: 2, cat: 'Anime' },
  { q: 'Which Valorant weapon costs 2,900 credits and one-taps to the head at any range?', options: ['Phantom', 'Vandal', 'Spectre', 'Guardian'], ans: 1, cat: 'Valorant' },
  { q: 'In Genshin Impact, what element is Zhongli?', options: ['Electro', 'Geo', 'Pyro', 'Anemo'], ans: 1, cat: 'Genshin' },
  { q: 'Which anime studio animated Demon Slayer?', options: ['MAPPA', 'Ufotable', 'Wit Studio', 'Bones'], ans: 1, cat: 'Anime' }
];

async function fetchAITrivia(category) {
  const picked = category === 'Random'
    ? ['Valorant', 'Apex Legends', 'Genshin Impact', 'Fortnite', 'BGMI', 'Anime'][Math.floor(Math.random() * 6)]
    : category;

  const data = await generateJSON({
    model: config.geminiFastModel,
    prompt: `Generate ONE fun, factually accurate multiple-choice trivia question about ${picked}.
Return STRICT JSON:
{ "q": "question text", "options": ["opt A", "opt B", "opt C", "opt D"], "ans": 0, "cat": "${picked}" }
Where "ans" is the 0-based index (0..3) of the correct answer. Options must be short (<=60 chars).`,
    maxTokens: 250,
    temperature: 0.9,
    timeoutMs: 8000
  });

  if (
    !data?.q ||
    !Array.isArray(data.options) ||
    data.options.length !== 4 ||
    typeof data.ans !== 'number' ||
    data.ans < 0 ||
    data.ans > 3
  ) {
    throw new Error('Malformed AI trivia JSON');
  }
  return {
    q: String(data.q).slice(0, 300),
    options: data.options.map(o => String(o).slice(0, 75)),
    ans: data.ans,
    cat: `${picked} (AI)`
  };
}

async function handleTriviaButton(interaction) {
  const [, msgKey, choiceStr] = interaction.customId.split('_');
  const session = activeTrivia.get(msgKey);
  if (!session || session.answered) {
    return interaction.reply({ content: '⌛ This trivia question has already been answered!', flags: MessageFlags.Ephemeral });
  }

  const choice = parseInt(choiceStr, 10);
  const correct = choice === session.q.ans;
  session.answered = true;
  activeTrivia.delete(msgKey);

  let rewardText = '';
  if (correct) {
    const coins = await addCoins(interaction.guildId, interaction.user.id, 50);
    await awardXP(interaction.guild, interaction.member, 35);
    rewardText = `\n🎁 <@${interaction.user.id}> earned **+50 🪙** & **+35 XP**! (Balance: ${coins.toLocaleString()} 🪙)`;
    const q = await trackQuestProgress(interaction.guild, interaction.member, 'trivia').catch(() => null);
    if (q?.completed) {
      rewardText += `\n✅ Quest complete: **${q.def.label}** (+${q.def.coins} 🪙, +${q.def.xp} XP)` +
        (q.allDone && q.streak > 0 ? ` • 🔥 Streak **${q.streak}d** (+150 🪙)!` : '');
    }
  }

  const row = new ActionRowBuilder().addComponents(
    session.q.options.map((opt, idx) =>
      new ButtonBuilder()
        .setCustomId(`triv_done_${idx}`)
        .setLabel(opt)
        .setStyle(
          idx === session.q.ans
            ? ButtonStyle.Success
            : idx === choice
              ? ButtonStyle.Danger
              : ButtonStyle.Secondary
        )
        .setDisabled(true)
    )
  );

  const embed = new EmbedBuilder()
    .setColor(correct ? 0x22C55E : 0xEF4444)
    .setTitle(`${correct ? '✅' : '❌'} Trivia — ${session.q.cat}`)
    .setDescription(
      `**${session.q.q}**\n\n` +
      `Correct answer: **${session.q.options[session.q.ans]}**` +
      (correct ? rewardText : `\nAnswered by <@${interaction.user.id}> — better luck next time!`)
    );

  return interaction.update({ embeds: [embed], components: [row] });
}

module.exports = {
  handleTriviaButton,
  data: new SlashCommandBuilder()
    .setName('trivia')
    .setDescription('Gaming & anime trivia (infinite AI questions when Gemini is set!)')
    .addStringOption(o =>
      o
        .setName('category')
        .setDescription('Pick a category (default: Random)')
        .addChoices(
          { name: '🎲 Random', value: 'Random' },
          { name: '🎯 Valorant', value: 'Valorant' },
          { name: '🪂 Apex Legends', value: 'Apex Legends' },
          { name: '✨ Genshin Impact', value: 'Genshin Impact' },
          { name: '🏆 Fortnite', value: 'Fortnite' },
          { name: '📱 BGMI', value: 'BGMI' },
          { name: '⛩️ Anime', value: 'Anime' }
        )
        .setRequired(false)
    ),

  async execute(interaction) {
    const category = interaction.options.getString('category') || 'Random';
    await interaction.deferReply();

    let q = null;
    if (isAIEnabled()) {
      try {
        q = await fetchAITrivia(category);
      } catch (err) {
        console.warn('[AI TRIVIA FALLBACK]', err.message);
      }
    }
    if (!q) {
      const pool = category === 'Random'
        ? QUESTIONS
        : QUESTIONS.filter(x => x.cat.toLowerCase().includes(category.split(' ')[0].toLowerCase()));
      const source = pool.length > 0 ? pool : QUESTIONS;
      q = source[Math.floor(Math.random() * source.length)];
    }

    const key = String(Date.now()) + Math.floor(Math.random() * 1000);
    activeTrivia.set(key, { q, answered: false });

    const embed = new EmbedBuilder()
      .setColor(0x38BDF8)
      .setTitle(`🧠 ${q.cat} Trivia`)
      .setDescription(`**${q.q}**\n\nFirst to pick the right answer wins **50 🪙 & 35 XP**!`);

    const row = new ActionRowBuilder().addComponents(
      q.options.map((opt, idx) =>
        new ButtonBuilder()
          .setCustomId(`triv_${key}_${idx}`)
          .setLabel(opt)
          .setStyle(ButtonStyle.Primary)
      )
    );

    return interaction.editReply({ embeds: [embed], components: [row] });
  }
};
