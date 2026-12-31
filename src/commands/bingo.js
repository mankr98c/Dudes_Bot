const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  AttachmentBuilder,
  MessageFlags
} = require('discord.js');
const { renderBingoCardPng } = require('../utils/extraCards');
const { addCoins } = require('../utils/economyHelper');

const POOLS = {
  Gaming: [
    'Blames lag', 'Forgets to ready up', 'Whiffs an ult', 'Says "last game"', 'Goes AFK mid-queue',
    'Dies first', 'Clutch 1v3', 'Hot mic cough', 'Auto-locks DPS', 'Asks for drop',
    'Backseat games', 'Steals the kill', 'Runs out of ammo', 'Falls off map', 'Forgot to heal',
    'Hears boss music', 'No comms silence', 'Trash talks NPC', 'Lag spike excuse', 'Checks phone',
    'Finds gold loot', 'Team flashes', 'Wins by luck', 'Wrong button press', '3AM energy'
  ],
  Movie: [
    'Someone talks over twist', 'Falls asleep early', 'Snack crunch on mic', 'Predicts ending', 'Paused for bathroom',
    'Calls CGI bad', 'Checks phone mid-scene', 'Recognizes actor', 'Says "book was better"', 'Rewinds a scene',
    'Quotes famous line', 'Audio desync moment', 'Debates sequel', 'Cries at sad part', 'Laughs at villain',
    'Forgot character name', 'Pizza arrives late', 'Volume too quiet', 'Post-credits wait', 'Rates it 10/10',
    'Calls plot hole', 'Wants Anime instead', 'Brings pet on cam', 'Spoils accidentally', 'Starts another movie'
  ]
};

const activeBingos = new Map();

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function hasBingo(marked) {
  const set = new Set([...marked, 12]);
  for (let r = 0; r < 5; r++) {
    if ([0, 1, 2, 3, 4].every(c => set.has(r * 5 + c))) return true;
    if ([0, 1, 2, 3, 4].every(c => set.has(c * 5 + r))) return true;
  }
  if ([0, 6, 12, 18, 24].every(i => set.has(i))) return true;
  if ([4, 8, 12, 16, 20].every(i => set.has(i))) return true;
  return false;
}

function buildSelect(id, cells, marked, won) {
  const options = cells
    .map((label, i) => ({ label: `${marked.includes(i) ? '✅ ' : ''}${label.slice(0, 60)}`, value: String(i) }))
    .filter((_, i) => i !== 12)
    .slice(0, 24);
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`bng_${id}`)
      .setPlaceholder(won ? '🎉 BINGO WON! Start a new card with /bingo' : 'Tap to stamp / unstamp a square...')
      .addOptions(options)
      .setDisabled(won)
  );
}

async function handleBingoSelect(interaction) {
  const id = interaction.customId.replace('bng_', '');
  const game = activeBingos.get(id);
  if (!game) return interaction.reply({ content: '⌛ This bingo card expired — run `/bingo new`!', flags: MessageFlags.Ephemeral });
  if (game.ownerId !== interaction.user.id) {
    return interaction.reply({ content: '⚠️ Only the card owner can stamp this card! Run `/bingo new` for your own.', flags: MessageFlags.Ephemeral });
  }
  const idx = Number(interaction.values[0]);
  const pos = game.marked.indexOf(idx);
  if (pos >= 0) game.marked.splice(pos, 1);
  else game.marked.push(idx);

  let wonNow = false;
  if (!game.won && hasBingo(game.marked)) {
    game.won = true;
    wonNow = true;
    await addCoins(interaction.guildId, interaction.user.id, 200);
  }
  const png = await renderBingoCardPng({ title: game.title, cells: game.cells, marked: game.marked });
  return interaction.update({
    content: wonNow ? `🎉 **BINGO!!** <@${interaction.user.id}> hit 5 in a row and won **+200 🪙**!` : `🎲 **${interaction.user.username}'s Bingo Card** (${game.marked.length + 1}/25 stamped)`,
    files: [new AttachmentBuilder(png, { name: 'bingo.png' })],
    components: [buildSelect(id, game.cells, game.marked, game.won)]
  });
}

module.exports = {
  handleBingoSelect,
  data: new SlashCommandBuilder()
    .setName('bingo')
    .setDescription('Generate an interactive 5×5 Cyberpunk PNG Bingo card (+200 coins on Bingo!)')
    .addSubcommand(sub =>
      sub.setName('new').setDescription('Start a fresh Bingo card')
        .addStringOption(o =>
          o.setName('theme').setDescription('Bingo theme').setRequired(false)
            .addChoices({ name: '🎮 Gaming Night', value: 'Gaming' }, { name: '🎬 Movie Night', value: 'Movie' })
        )
    ),

  async execute(interaction) {
    await interaction.deferReply();
    const theme = interaction.options.getString('theme') || 'Gaming';
    const cells = shuffle(POOLS[theme] || POOLS.Gaming).slice(0, 25);
    const id = String(Date.now()) + Math.floor(Math.random() * 100);
    activeBingos.set(id, { ownerId: interaction.user.id, title: `${theme} Night`, cells, marked: [], won: false });

    const png = await renderBingoCardPng({ title: `${theme} Night`, cells, marked: [] });
    return interaction.editReply({
      content: `🎲 **${interaction.user.username}'s ${theme} Bingo Card** — tap below to stamp squares!`,
      files: [new AttachmentBuilder(png, { name: 'bingo.png' })],
      components: [buildSelect(id, cells, [], false)]
    });
  }
};
