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
    .setDescription('Quick gaming & anime trivia — win coins & XP!'),

  async execute(interaction) {
    const q = QUESTIONS[Math.floor(Math.random() * QUESTIONS.length)];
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

    return interaction.reply({ embeds: [embed], components: [row] });
  }
};
