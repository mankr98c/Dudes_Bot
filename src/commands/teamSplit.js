const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  PermissionFlagsBits,
  MessageFlags
} = require('discord.js');
const { saveTempChannel } = require('../utils/voiceControl');

const activeSplits = new Map();

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function splitIntoTeams(memberIds) {
  const shuffled = shuffle(memberIds);
  const mid = Math.ceil(shuffled.length / 2);
  return {
    teamA: shuffled.slice(0, mid),
    teamB: shuffled.slice(mid)
  };
}

function buildSplitEmbed(split) {
  const fmt = (ids) => ids.length ? ids.map((id, i) => `${i + 1}. <@${id}>`).join('\n') : '_Empty_';
  return new EmbedBuilder()
    .setColor(0x5865F2)
    .setTitle(`⚔️ Team Split${split.label ? ` — ${split.label}` : ''}`)
    .setDescription(`Split **${split.teamA.length + split.teamB.length}** player(s) from <#${split.sourceChannelId}>`)
    .addFields(
      { name: `🔴 Team A (${split.teamA.length})`, value: fmt(split.teamA), inline: true },
      { name: `🔵 Team B (${split.teamB.length})`, value: fmt(split.teamB), inline: true }
    )
    .setFooter({ text: 'Click Re-Roll to shuffle again, or Split Into VCs to move everyone automatically!' })
    .setTimestamp();
}

function buildSplitComponents(key, moved = false) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`tsplit_reroll_${key}`)
        .setLabel('Re-Roll Teams')
        .setEmoji('🔀')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId(`tsplit_move_${key}`)
        .setLabel(moved ? 'Moved to VCs' : 'Move to 2 VCs')
        .setEmoji('🔊')
        .setStyle(ButtonStyle.Success)
        .setDisabled(moved)
    )
  ];
}

async function handleTeamSplitButton(interaction) {
  const [, action, key] = interaction.customId.split('_');
  const split = activeSplits.get(key);
  if (!split) {
    return interaction.reply({
      content: '⚠️ This team split session expired. Run `/team-split` again!',
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'reroll') {
    const allIds = [...split.teamA, ...split.teamB];
    const { teamA, teamB } = splitIntoTeams(allIds);
    split.teamA = teamA;
    split.teamB = teamB;
    return interaction.update({
      embeds: [buildSplitEmbed(split)],
      components: buildSplitComponents(key, false)
    });
  }

  if (action === 'move') {
    if (!interaction.member.permissions.has(PermissionFlagsBits.MoveMembers) && interaction.user.id !== split.hostId) {
      return interaction.reply({
        content: '❌ Only the split host or someone with **Move Members** permission can move teams.',
        flags: MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const { guild } = interaction;
    const srcCh = guild.channels.cache.get(split.sourceChannelId);
    const parentId = srcCh?.parentId || null;

    const createAndMove = async (name, ids) => {
      const ch = await guild.channels.create({
        name,
        type: ChannelType.GuildVoice,
        parent: parentId,
        userLimit: Math.max(0, ids.length),
        reason: '/team-split Move to 2 VCs'
      });
      await saveTempChannel({
        channelId: ch.id,
        guildId: guild.id,
        ownerId: ids[0] || interaction.user.id,
        controlMessageId: null,
        isLocked: false,
        isHidden: false,
        customName: true,
        lastRenamedAt: Date.now(),
        createdAt: Date.now()
      });

      let movedCount = 0;
      for (const id of ids) {
        const m = await guild.members.fetch(id).catch(() => null);
        if (m && m.voice?.channelId) {
          await m.voice.setChannel(ch, 'Team split auto-move').catch(() => {});
          movedCount++;
        }
      }
      return { ch, movedCount };
    };

    try {
      const a = await createAndMove('🔴・Team A', split.teamA);
      const b = await createAndMove('🔵・Team B', split.teamB);

      await interaction.message.edit({
        embeds: [buildSplitEmbed(split)],
        components: buildSplitComponents(key, true)
      }).catch(() => {});

      return interaction.editReply({
        content: `✅ Created ${a.ch} (**${a.movedCount}** moved) and ${b.ch} (**${b.movedCount}** moved)! Both rooms auto-delete when empty.`
      });
    } catch (err) {
      console.error('[TEAM-SPLIT ERROR]', err.message);
      return interaction.editReply({
        content: '⚠️ Failed to create team VCs or move members. Check that I have **Manage Channels** and **Move Members** permissions.'
      });
    }
  }
}

module.exports = {
  splitIntoTeams,
  handleTeamSplitButton,
  data: new SlashCommandBuilder()
    .setName('team-split')
    .setDescription('Randomly split everyone in your voice channel into Team A vs Team B')
    .addStringOption(o =>
      o.setName('game').setDescription('Optional label (e.g. Valorant 5v5, Custom In-House)').setRequired(false)
    ),

  async execute(interaction) {
    const vc = interaction.member?.voice?.channel;
    if (!vc) {
      return interaction.reply({
        content: '⚠️ Join a voice channel first so I know who to split!',
        flags: MessageFlags.Ephemeral
      });
    }

    const humans = [...vc.members.values()].filter(m => !m.user.bot).map(m => m.id);
    if (humans.length < 2) {
      return interaction.reply({
        content: '⚠️ Need at least **2** non-bot members in your voice channel to split into teams.',
        flags: MessageFlags.Ephemeral
      });
    }

    const label = interaction.options.getString('game')?.trim() || '';
    const { teamA, teamB } = splitIntoTeams(humans);
    const key = String(Date.now()) + Math.floor(Math.random() * 1000);
    const split = {
      key,
      hostId: interaction.user.id,
      sourceChannelId: vc.id,
      label,
      teamA,
      teamB
    };
    activeSplits.set(key, split);

    return interaction.reply({
      embeds: [buildSplitEmbed(split)],
      components: buildSplitComponents(key, false)
    });
  }
};
