const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags
} = require('discord.js');

const games = new Map();
const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

function checkWinner(board) {
  for (const [a, b, c] of WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[b] === board[c]) return board[a];
  }
  return board.every(Boolean) ? 'DRAW' : null;
}

function buildBoardRows(gameId, g, disabled = false) {
  const rows = [];
  for (let r = 0; r < 3; r++) {
    const row = new ActionRowBuilder();
    for (let c = 0; c < 3; c++) {
      const idx = r * 3 + c;
      const cell = g.board[idx];
      row.addComponents(
        new ButtonBuilder()
          .setCustomId(`ttt_${gameId}_${idx}`)
          .setLabel(cell === 'X' ? 'X' : cell === 'O' ? 'O' : '·')
          .setStyle(cell === 'X' ? ButtonStyle.Danger : cell === 'O' ? ButtonStyle.Primary : ButtonStyle.Secondary)
          .setDisabled(disabled || Boolean(cell))
      );
    }
    rows.push(row);
  }
  return rows;
}

function buildEmbed(g, result = null) {
  let desc = `❌ <@${g.x}> vs ⭕ <@${g.o}>\n\n`;
  if (result === 'DRAW') desc += '🤝 **It\'s a draw!**';
  else if (result) desc += `🏆 **<@${result === 'X' ? g.x : g.o}> wins!**`;
  else desc += `Turn: ${g.turn === 'X' ? `❌ <@${g.x}>` : `⭕ <@${g.o}>`}`;

  return new EmbedBuilder()
    .setColor(result === 'DRAW' ? 0xF59E0B : result ? 0x22C55E : 0x5865F2)
    .setTitle('🎮 Tic-Tac-Toe')
    .setDescription(desc);
}

async function handleTTTButton(interaction) {
  const [, gameId, idxStr] = interaction.customId.split('_');
  const g = games.get(gameId);
  if (!g) return interaction.reply({ content: '⌛ This game expired.', flags: MessageFlags.Ephemeral });

  const expectedPlayer = g.turn === 'X' ? g.x : g.o;
  if (interaction.user.id !== expectedPlayer) {
    return interaction.reply({ content: '⏳ Not your turn!', flags: MessageFlags.Ephemeral });
  }

  const idx = parseInt(idxStr, 10);
  if (g.board[idx]) return;

  g.board[idx] = g.turn;
  const result = checkWinner(g.board);
  if (result) {
    games.delete(gameId);
    return interaction.update({ embeds: [buildEmbed(g, result)], components: buildBoardRows(gameId, g, true) });
  }

  g.turn = g.turn === 'X' ? 'O' : 'X';
  return interaction.update({ embeds: [buildEmbed(g)], components: buildBoardRows(gameId, g, false) });
}

module.exports = {
  checkWinner,
  handleTTTButton,
  data: new SlashCommandBuilder()
    .setName('tictactoe')
    .setDescription('Play Tic-Tac-Toe against another member with buttons')
    .addUserOption(o => o.setName('opponent').setDescription('Who do you want to challenge?').setRequired(true)),

  async execute(interaction) {
    const opp = interaction.options.getUser('opponent');
    if (opp.bot || opp.id === interaction.user.id) {
      return interaction.reply({ content: '⚠️ Pick another human member to challenge!', flags: MessageFlags.Ephemeral });
    }
    const gameId = String(Date.now()) + Math.floor(Math.random() * 1000);
    const g = { x: interaction.user.id, o: opp.id, turn: 'X', board: Array(9).fill(null) };
    games.set(gameId, g);
    return interaction.reply({
      content: `<@${opp.id}>, you've been challenged to **Tic-Tac-Toe**!`,
      embeds: [buildEmbed(g)],
      components: buildBoardRows(gameId, g, false),
      allowedMentions: { users: [opp.id] }
    });
  }
};
