const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  MessageFlags
} = require('discord.js');
const db = require('../db');

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pairPlayers(players) {
  const matches = [];
  for (let i = 0; i < players.length; i += 2) {
    const p1 = players[i];
    const p2 = players[i + 1] || null; // Bye
    matches.push({ p1, p2, winner: p2 === null ? p1 : null });
  }
  return matches;
}

function buildTournamentEmbed(t) {
  const embed = new EmbedBuilder()
    .setColor(t.status === 'completed' ? 0x22C55E : t.status === 'active' ? 0xF59E0B : 0x5865F2)
    .setTitle(`🏆 Tournament #${t.id}: ${t.title}`)
    .setDescription(
      `Game: **${t.game}** • Host: <@${t.host_id}>\n` +
      `Status: **${t.status.toUpperCase()}**` +
      (t.champion_id ? `\n\n👑 **Champion: <@${t.champion_id}>!**` : '')
    );

  const players = Array.isArray(t.players) ? t.players : [];
  embed.addFields({
    name: `Players (${players.length}/${t.max_players})`,
    value: players.length ? players.map(id => `<@${id}>`).join(', ') : '_None yet — click Join!_'
  });

  const rounds = Array.isArray(t.rounds) ? t.rounds : [];
  rounds.forEach((round, rIdx) => {
    const label = rIdx === rounds.length - 1 && round.length === 1 ? 'Finals' : `Round ${rIdx + 1}`;
    const lines = round.map((m, mIdx) => {
      const a = `<@${m.p1}>`;
      const b = m.p2 ? `<@${m.p2}>` : '_BYE_';
      const w = m.winner ? ` → 🏆 <@${m.winner}>` : '';
      return `M${mIdx + 1}: ${a} vs ${b}${w}`;
    });
    embed.addFields({ name: label, value: lines.join('\n').slice(0, 1024) });
  });

  embed.setFooter({ text: 'Host commands: /tournament start | /tournament win' });
  return embed;
}

function buildTournamentComponents(t) {
  if (t.status !== 'open') return [];
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`tourney_join_${t.id}`)
        .setLabel('Join Tournament')
        .setEmoji('🏆')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(`tourney_leave_${t.id}`)
        .setLabel('Leave')
        .setStyle(ButtonStyle.Secondary)
    )
  ];
}

async function loadTournament(id) {
  const res = await db.query('SELECT * FROM tournaments WHERE id = $1', [Number(id)]);
  const r = res.rows[0];
  if (!r) return null;
  return {
    ...r,
    players: Array.isArray(r.players) ? r.players : JSON.parse(r.players || '[]'),
    rounds: Array.isArray(r.rounds) ? r.rounds : JSON.parse(r.rounds || '[]')
  };
}

async function saveTournament(t) {
  await db.query(
    `UPDATE tournaments SET players = $1::jsonb, rounds = $2::jsonb, status = $3, champion_id = $4 WHERE id = $5`,
    [JSON.stringify(t.players), JSON.stringify(t.rounds), t.status, t.champion_id || null, t.id]
  );
}

async function handleTournamentButton(interaction) {
  if (!db.isDBReady()) {
    return interaction.reply({ content: '⚠️ Database offline.', flags: MessageFlags.Ephemeral });
  }
  const [, action, idStr] = interaction.customId.split('_');
  const t = await loadTournament(idStr);
  if (!t || t.status !== 'open') {
    return interaction.reply({ content: '⚠️ Registration for this tournament is closed.', flags: MessageFlags.Ephemeral });
  }

  const uid = interaction.user.id;
  if (action === 'join') {
    if (t.players.includes(uid)) {
      return interaction.reply({ content: 'You already joined!', flags: MessageFlags.Ephemeral });
    }
    if (t.players.length >= t.max_players) {
      return interaction.reply({ content: 'Tournament is full!', flags: MessageFlags.Ephemeral });
    }
    t.players.push(uid);
  } else if (action === 'leave') {
    t.players = t.players.filter(id => id !== uid);
  }

  await saveTournament(t);
  return interaction.update({
    embeds: [buildTournamentEmbed(t)],
    components: buildTournamentComponents(t)
  });
}

module.exports = {
  handleTournamentButton,
  data: new SlashCommandBuilder()
    .setName('tournament')
    .setDescription('Create & manage single-elimination tournaments for game nights')
    .addSubcommand(sub =>
      sub
        .setName('create')
        .setDescription('Open a new tournament signup')
        .addStringOption(o => o.setName('title').setDescription('Tournament name').setRequired(true))
        .addStringOption(o => o.setName('game').setDescription('Game (e.g. Valorant 1v1, BGMI, Fortnite)').setRequired(true))
        .addIntegerOption(o => o.setName('max_players').setDescription('Max players (2–32, default 8)').setMinValue(2).setMaxValue(32).setRequired(false))
    )
    .addSubcommand(sub =>
      sub
        .setName('start')
        .setDescription('Lock signups & generate Round 1 bracket')
        .addIntegerOption(o => o.setName('id').setDescription('Tournament ID').setRequired(true))
    )
    .addSubcommand(sub =>
      sub
        .setName('win')
        .setDescription('Record a match winner and auto-advance rounds')
        .addIntegerOption(o => o.setName('id').setDescription('Tournament ID').setRequired(true))
        .addUserOption(o => o.setName('winner').setDescription('Match winner').setRequired(true))
    ),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({ content: '⚠️ Tournaments require PostgreSQL.', flags: MessageFlags.Ephemeral });
    }
    const sub = interaction.options.getSubcommand();

    if (sub === 'create') {
      const title = interaction.options.getString('title').trim();
      const game = interaction.options.getString('game').trim();
      const maxPlayers = interaction.options.getInteger('max_players') || 8;

      const ins = await db.query(
        `INSERT INTO tournaments (guild_id, channel_id, host_id, title, game, max_players, players, rounds, status, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,'[]'::jsonb,'open',$8) RETURNING *`,
        [interaction.guildId, interaction.channelId, interaction.user.id, title, game, maxPlayers, JSON.stringify([interaction.user.id]), Date.now()]
      );
      const t = { ...ins.rows[0], players: [interaction.user.id], rounds: [] };

      await interaction.reply({
        embeds: [buildTournamentEmbed(t)],
        components: buildTournamentComponents(t)
      });
      const msg = await interaction.fetchReply();
      await db.query('UPDATE tournaments SET message_id = $1 WHERE id = $2', [msg.id, t.id]);
      return;
    }

    const id = interaction.options.getInteger('id');
    const t = await loadTournament(id);
    if (!t || t.guild_id !== interaction.guildId) {
      return interaction.reply({ content: `⚠️ Tournament #${id} not found.`, flags: MessageFlags.Ephemeral });
    }

    const isHostOrMod = interaction.user.id === t.host_id || interaction.member.permissions.has(PermissionFlagsBits.ManageEvents);
    if (!isHostOrMod) {
      return interaction.reply({ content: '❌ Only the tournament host or a moderator can do that.', flags: MessageFlags.Ephemeral });
    }

    if (sub === 'start') {
      if (t.status !== 'open') return interaction.reply({ content: 'Tournament already started.', flags: MessageFlags.Ephemeral });
      if (t.players.length < 2) return interaction.reply({ content: 'Need at least 2 players to start!', flags: MessageFlags.Ephemeral });

      t.rounds = [pairPlayers(shuffle(t.players))];
      t.status = 'active';
      await saveTournament(t);

      // Update original signup embed if reachable
      if (t.message_id) {
        const ch = await interaction.guild.channels.fetch(t.channel_id).catch(() => null);
        const orig = ch ? await ch.messages.fetch(t.message_id).catch(() => null) : null;
        if (orig) await orig.edit({ embeds: [buildTournamentEmbed(t)], components: [] }).catch(() => {});
      }

      return interaction.reply({ embeds: [buildTournamentEmbed(t)] });
    }

    if (sub === 'win') {
      if (t.status !== 'active') return interaction.reply({ content: 'Tournament is not active.', flags: MessageFlags.Ephemeral });
      const winner = interaction.options.getUser('winner');
      const currentRound = t.rounds[t.rounds.length - 1];
      const match = currentRound.find(m => !m.winner && (m.p1 === winner.id || m.p2 === winner.id));
      if (!match) {
        return interaction.reply({ content: `⚠️ No open match found for <@${winner.id}> in the current round.`, flags: MessageFlags.Ephemeral });
      }

      match.winner = winner.id;
      const allDone = currentRound.every(m => Boolean(m.winner));
      if (allDone) {
        const advancing = currentRound.map(m => m.winner);
        if (advancing.length === 1) {
          t.status = 'completed';
          t.champion_id = advancing[0];
        } else {
          t.rounds.push(pairPlayers(advancing));
        }
      }

      await saveTournament(t);
      return interaction.reply({
        content: t.champion_id ? `👑 **${t.title}** Champion: <@${t.champion_id}>!` : `✅ Recorded win for <@${winner.id}>!`,
        embeds: [buildTournamentEmbed(t)]
      });
    }
  }
};
