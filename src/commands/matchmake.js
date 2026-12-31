const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  MessageFlags
} = require('discord.js');
const db = require('../db');
const { buildControlPanel, saveTempChannel } = require('../utils/voiceControl');

const GAME_FIELD = {
  Valorant: { col: 'riot_id', needle: 'valorant', emoji: '🎯' },
  Apex: { col: 'apex_id', needle: 'apex', emoji: '🪂' },
  Genshin: { col: 'genshin_uid', needle: 'genshin', emoji: '✨' },
  Fortnite: { col: 'fortnite_id', needle: 'fortnite', emoji: '🏆' },
  Mobile: { col: 'bgmi_id', needle: 'bgmi', emoji: '📱' }
};

async function handleMatchmakeButton(interaction) {
  const game = interaction.customId.replace('mm_vc_', '');
  const { guild, member } = interaction;
  const parent = guild.channels.cache.find(c => c.type === ChannelType.GuildCategory && c.name.toLowerCase().includes('temp'));
  const vc = await guild.channels.create({
    name: `🎮・${game} Squad`,
    type: ChannelType.GuildVoice,
    parent: parent?.id || null
  }).catch(() => null);
  if (!vc) return interaction.reply({ content: '⚠️ Could not create a VC — check my Manage Channels perm.', flags: MessageFlags.Ephemeral });

  await vc.send(buildControlPanel(vc, member.id, { isLocked: false, isHidden: false })).catch(() => {});
  await saveTempChannel({ channelId: vc.id, guildId: guild.id, ownerId: member.id, isLocked: false, isHidden: false, createdAt: Date.now() });
  return interaction.reply({ content: `🔊 Spun up <#${vc.id}>! Hop in and ping your matches!`, flags: MessageFlags.Ephemeral });
}

module.exports = {
  handleMatchmakeButton,
  data: new SlashCommandBuilder()
    .setName('matchmake')
    .setDescription('Find online squadmates matching your game & saved /profile IGN!')
    .addStringOption(o =>
      o.setName('game').setDescription('Game to matchmake for').setRequired(true)
        .addChoices(
          { name: '🎯 Valorant', value: 'Valorant' },
          { name: '🪂 Apex Legends', value: 'Apex' },
          { name: '✨ Genshin Impact', value: 'Genshin' },
          { name: '🏆 Fortnite', value: 'Fortnite' },
          { name: '📱 Mobile Games', value: 'Mobile' }
        )
    ),

  async execute(interaction) {
    const game = interaction.options.getString('game');
    const meta = GAME_FIELD[game];
    const { guild } = interaction;

    let profileMap = new Map();
    if (db.isDBReady()) {
      const r = await db.query(`SELECT user_id, ${meta.col} AS ign FROM user_profiles WHERE guild_id = $1 AND ${meta.col} IS NOT NULL`, [guild.id]);
      for (const row of r.rows) profileMap.set(row.user_id, row.ign);
    }

    const matches = [];
    for (const m of guild.members.cache.values()) {
      if (m.user.bot || m.id === interaction.user.id) continue;
      const status = m.presence?.status || 'offline';
      const playing = m.presence?.activities?.some(a => a.name.toLowerCase().includes(meta.needle));
      const hasIgn = profileMap.has(m.id);
      if ((status !== 'offline' && hasIgn) || playing) {
        matches.push({ id: m.id, status, playing, ign: profileMap.get(m.id) || null });
      }
    }

    matches.sort((a, b) => Number(b.playing) - Number(a.playing));
    const lines = matches.slice(0, 10).map(x =>
      `${x.playing ? '🟢 **PLAYING NOW**' : x.status === 'online' ? '🟡 Online' : '🔵 Idle'} • <@${x.id}>${x.ign ? ` (\`${x.ign}\`)` : ''}`
    );

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`mm_vc_${game}`).setLabel(`Spin Up ${game} VC`).setEmoji('🔊').setStyle(ButtonStyle.Success)
    );

    return interaction.reply({
      embeds: [
        new EmbedBuilder()
          .setColor(0x00F0FF)
          .setTitle(`${meta.emoji} Smart Matchmaker — ${game}`)
          .setDescription(lines.length ? lines.join('\n') : `*No matching online teammates found right now — try \`/lfg\` or spin up a VC below!*`)
          .setFooter({ text: 'Save your IGN with /profile set to appear in Matchmaker!' })
      ],
      components: [row]
    });
  }
};
