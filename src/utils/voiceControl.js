const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
  MessageFlags,
  PermissionFlagsBits
} = require('discord.js');
const db = require('../db');
const config = require('../config');
const { findRole } = require('./roleHelper');
const { resolveChannel } = require('./settings');
const { buildPartyPicker, buildPartyRoundPayload } = require('./partyGames');

// Cooldown map for "Ping Squad" button (15 min per channel)
const pingSquadCooldowns = new Map();

// In-memory cache synced with Postgres
const tempChannels = new Map();

function buildControlPanel(channel, ownerId, state = {}) {
  const isLocked = Boolean(state.isLocked);
  const isHidden = Boolean(state.isHidden);
  const limitLabel = channel.userLimit > 0 ? `${channel.userLimit} users` : 'Unlimited';

  const embed = new EmbedBuilder()
    .setColor(isLocked ? 0xE11D48 : 0x5865F2)
    .setTitle('🎛️ Voice Room Controls')
    .setDescription(
      `Room Owner: <@${ownerId}>\n` +
      `Status: ${isLocked ? '🔒 Locked' : '🔓 Open'} • ${isHidden ? '👻 Hidden' : '👁️ Visible'}\n` +
      `Limit: **${limitLabel}**\n\n` +
      'Use the buttons below to manage your room. Only the room owner (or moderators) can use these controls.'
    )
    .setFooter({ text: 'Room auto-deletes when empty' });

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`vc_lock_${channel.id}`)
      .setLabel(isLocked ? 'Unlock' : 'Lock')
      .setEmoji(isLocked ? '🔓' : '🔒')
      .setStyle(isLocked ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`vc_hide_${channel.id}`)
      .setLabel(isHidden ? 'Unhide' : 'Hide')
      .setEmoji(isHidden ? '👁️' : '👻')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`vc_rename_${channel.id}`)
      .setLabel('Rename')
      .setEmoji('✏️')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`vc_limit_${channel.id}`)
      .setLabel('Set Limit')
      .setEmoji('👥')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`vc_kick_${channel.id}`)
      .setLabel('Kick')
      .setEmoji('👢')
      .setStyle(ButtonStyle.Danger)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`vc_preset_${channel.id}_2`)
      .setLabel('Duo (2)')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`vc_preset_${channel.id}_3`)
      .setLabel('Apex (3)')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`vc_preset_${channel.id}_5`)
      .setLabel('Valo (5)')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`vc_preset_${channel.id}_0`)
      .setLabel('Unlimited')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`vc_transfer_${channel.id}`)
      .setLabel('Transfer')
      .setEmoji('👑')
      .setStyle(ButtonStyle.Secondary)
  );

  const row3 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`vc_pingsquad_${channel.id}`)
      .setLabel('Ping Squad to Join')
      .setEmoji('📣')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`vc_party_${channel.id}`)
      .setLabel('Party Game')
      .setEmoji('🎲')
      .setStyle(ButtonStyle.Primary)
  );

  return { embeds: [embed], components: [row1, row2, row3] };
}

async function saveTempChannel(data) {
  tempChannels.set(data.channelId, data);
  if (db.isDBReady()) {
    try {
      await db.query(
        `INSERT INTO temp_channels (channel_id, guild_id, owner_id, control_message_id, is_locked, is_hidden, custom_name, last_renamed_at, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (channel_id)
         DO UPDATE SET
           owner_id = EXCLUDED.owner_id,
           control_message_id = EXCLUDED.control_message_id,
           is_locked = EXCLUDED.is_locked,
           is_hidden = EXCLUDED.is_hidden,
           custom_name = EXCLUDED.custom_name,
           last_renamed_at = EXCLUDED.last_renamed_at`,
        [
          data.channelId,
          data.guildId,
          data.ownerId,
          data.controlMessageId || null,
          Boolean(data.isLocked),
          Boolean(data.isHidden),
          Boolean(data.customName),
          Number(data.lastRenamedAt || 0),
          data.createdAt || Date.now()
        ]
      );
    } catch (err) {
      console.error('[VC DB ERROR] saveTempChannel:', err.message);
    }
  }
}

async function getTempChannel(channelId) {
  if (tempChannels.has(channelId)) return tempChannels.get(channelId);
  if (db.isDBReady()) {
    try {
      const res = await db.query('SELECT * FROM temp_channels WHERE channel_id = $1', [channelId]);
      const row = res.rows[0];
      if (row) {
        const data = {
          channelId: row.channel_id,
          guildId: row.guild_id,
          ownerId: row.owner_id,
          controlMessageId: row.control_message_id,
          isLocked: Boolean(row.is_locked),
          isHidden: Boolean(row.is_hidden),
          customName: Boolean(row.custom_name),
          lastRenamedAt: Number(row.last_renamed_at || 0),
          createdAt: Number(row.created_at)
        };
        tempChannels.set(channelId, data);
        return data;
      }
    } catch (err) {
      console.error('[VC DB ERROR] getTempChannel:', err.message);
    }
  }
  return null;
}

async function deleteTempChannelRecord(channelId) {
  tempChannels.delete(channelId);
  if (db.isDBReady()) {
    try {
      await db.query('DELETE FROM temp_channels WHERE channel_id = $1', [channelId]);
    } catch (err) {
      console.error('[VC DB ERROR] deleteTempChannelRecord:', err.message);
    }
  }
}

async function refreshControlMessage(channel, meta) {
  if (!meta.controlMessageId) return;
  try {
    const msg = await channel.messages.fetch(meta.controlMessageId).catch(() => null);
    if (msg) {
      await msg.edit(buildControlPanel(channel, meta.ownerId, meta));
    }
  } catch (err) {
    console.warn('[VC PANEL WARN] Failed to refresh control message:', err.message);
  }
}

function canManageRoom(member, meta) {
  return member.id === meta.ownerId || member.permissions.has(PermissionFlagsBits.MoveMembers);
}

async function handleVoiceButton(interaction) {
  const { customId, guild, member } = interaction;
  const parts = customId.split('_');
  // vc_<action>_<channelId>[_<preset>]
  const action = parts[1];
  const channelId = parts[2];
  const presetValue = parts[3];

  const meta = await getTempChannel(channelId);
  const channel = guild.channels.cache.get(channelId) || await guild.channels.fetch(channelId).catch(() => null);

  if (!meta || !channel) {
    return interaction.reply({
      content: '⚠️ This temporary voice room no longer exists.',
      flags: MessageFlags.Ephemeral
    });
  }

  // Party games can be started by anyone currently in the VC (or staff)
  if (action === 'party') {
    if (!channel.members.has(member.id) && !canManageRoom(member, meta)) {
      return interaction.reply({
        content: '🎧 Hop into this voice room first to start a party game!',
        flags: MessageFlags.Ephemeral
      });
    }
    return interaction.reply({ ...buildPartyPicker(channelId), flags: MessageFlags.Ephemeral });
  }

  if (action === 'pgpick') {
    if (!channel.members.has(member.id) && !canManageRoom(member, meta)) {
      return interaction.reply({
        content: '🎧 Hop into this voice room first to play!',
        flags: MessageFlags.Ephemeral
      });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const mode = ['tod', 'nhie', 'wmlt'].includes(presetValue) ? presetValue : 'tod';
    const payload = await buildPartyRoundPayload(channel, mode);
    await channel.send(payload).catch(() => {});
    return interaction.editReply({ content: '🎲 Launched a round in the voice room chat!' });
  }

  if (!canManageRoom(member, meta)) {
    return interaction.reply({
      content: `❌ Only the room owner (<@${meta.ownerId}>) or a moderator can control this room.`,
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'lock') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    meta.isLocked = !meta.isLocked;
    await channel.permissionOverwrites.edit(guild.roles.everyone, {
      Connect: meta.isLocked ? false : null
    });
    await saveTempChannel(meta);
    await refreshControlMessage(channel, meta);
    return interaction.editReply({
      content: meta.isLocked ? '🔒 Room **locked**. New members cannot join.' : '🔓 Room **unlocked**. Anyone can join.'
    });
  }

  if (action === 'hide') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    meta.isHidden = !meta.isHidden;
    await channel.permissionOverwrites.edit(guild.roles.everyone, {
      ViewChannel: meta.isHidden ? false : null
    });
    await saveTempChannel(meta);
    await refreshControlMessage(channel, meta);
    return interaction.editReply({
      content: meta.isHidden ? '👻 Room **hidden** from other members.' : '👁️ Room is now **visible** again.'
    });
  }

  if (action === 'preset') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const limit = Math.max(0, Math.min(99, parseInt(presetValue, 10) || 0));
    await channel.setUserLimit(limit);
    await refreshControlMessage(channel, meta);
    return interaction.editReply({
      content: limit === 0 ? '👥 User limit removed (**Unlimited**).' : `👥 User limit set to **${limit}** members.`
    });
  }

  if (action === 'rename') {
    const modal = new ModalBuilder()
      .setCustomId(`vcmodal_rename_${channelId}`)
      .setTitle('Rename Your Voice Room')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('room_name')
            .setLabel('New room name')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(80)
            .setRequired(true)
            .setPlaceholder('e.g. Apex Ranked Grind')
        )
      );
    return interaction.showModal(modal);
  }

  if (action === 'limit') {
    const modal = new ModalBuilder()
      .setCustomId(`vcmodal_limit_${channelId}`)
      .setTitle('Set Voice Room User Limit')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('room_limit')
            .setLabel('User limit (0 for unlimited, max 99)')
            .setStyle(TextInputStyle.Short)
            .setMaxLength(2)
            .setRequired(true)
            .setPlaceholder('3')
        )
      );
    return interaction.showModal(modal);
  }

  if (action === 'kick') {
    const selectRow = new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`vcselect_kick_${channelId}`)
        .setPlaceholder('Select a member to disconnect from your room')
        .setMinValues(1)
        .setMaxValues(1)
    );
    return interaction.reply({
      content: '👢 Pick a member to disconnect from this voice room:',
      components: [selectRow],
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'transfer') {
    const selectRow = new ActionRowBuilder().addComponents(
      new UserSelectMenuBuilder()
        .setCustomId(`vcselect_transfer_${channelId}`)
        .setPlaceholder('Select the new room owner')
        .setMinValues(1)
        .setMaxValues(1)
    );
    return interaction.reply({
      content: '👑 Pick a member currently in your room to transfer ownership to:',
      components: [selectRow],
      flags: MessageFlags.Ephemeral
    });
  }

  if (action === 'pingsquad') {
    const last = pingSquadCooldowns.get(channelId) || 0;
    const cdMs = 15 * 60 * 1000;
    if (Date.now() - last < cdMs) {
      const nextUnix = Math.floor((last + cdMs) / 1000);
      return interaction.reply({
        content: `⏳ Squad ping is on cooldown — try again <t:${nextUnix}:R>.`,
        flags: MessageFlags.Ephemeral
      });
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const lower = channel.name.toLowerCase();
    let roleKey = null;
    if (lower.includes('valorant') || lower.includes('valo')) roleKey = 'role_valorant';
    else if (lower.includes('apex')) roleKey = 'role_apex';
    else if (lower.includes('genshin')) roleKey = 'role_genshin';
    else if (lower.includes('fortnite')) roleKey = 'role_fortnite';
    else if (lower.includes('mobile') || lower.includes('bgmi')) roleKey = 'role_mobile';

    const role = roleKey && config.roles[roleKey]
      ? await findRole(guild, config.roles[roleKey], { refresh: false })
      : null;

    const targetCh = await resolveChannel(guild, 'daily_checkin_channel_id', ['lfg', 'general']);
    if (!targetCh) {
      return interaction.editReply({ content: '⚠️ Could not find `#lfg` or `#general` to post the ping.' });
    }

    pingSquadCooldowns.set(channelId, Date.now());
    const prefix = role ? `${role} ` : '';
    await targetCh.send({
      content: `📣 ${prefix}<@${member.id}> is waiting in <#${channel.id}> (**${channel.name}**) — hop in and squad up!`,
      allowedMentions: role ? { roles: [role.id], users: [member.id] } : { users: [member.id] }
    });
    return interaction.editReply({ content: `✅ Pinged squad in ${targetCh}!` });
  }
}

async function transferRoomOwnership(channel, meta, newOwnerId, reasonText = null) {
  const oldOwnerId = meta.ownerId;
  if (oldOwnerId === newOwnerId) return false;

  // Remove elevated overwrites from previous owner safely
  await channel.permissionOverwrites.delete(oldOwnerId).catch(() => {});
  await channel.permissionOverwrites.edit(newOwnerId, {
    ManageChannels: true,
    MoveMembers: true,
    MuteMembers: true,
    DeafenMembers: true,
    Connect: true,
    ViewChannel: true
  }).catch(() => {});

  meta.ownerId = newOwnerId;
  await saveTempChannel(meta);
  await refreshControlMessage(channel, meta);

  const note = reasonText || `👑 <@${oldOwnerId}> transferred room ownership to <@${newOwnerId}>!`;
  await channel.send({ content: note, allowedMentions: { users: [newOwnerId] } }).catch(() => {});
  return true;
}

async function handleVoiceModal(interaction) {
  const [, action, channelId] = interaction.customId.split('_');
  const meta = await getTempChannel(channelId);
  const channel = interaction.guild.channels.cache.get(channelId) || await interaction.guild.channels.fetch(channelId).catch(() => null);

  if (!meta || !channel || !canManageRoom(interaction.member, meta)) {
    return interaction.reply({
      content: '⚠️ Room not found or you do not have permission to manage it.',
      flags: MessageFlags.Ephemeral
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  if (action === 'rename') {
    const rawName = interaction.fields.getTextInputValue('room_name').trim();
    const newName = rawName.startsWith('🎮') ? rawName : `🎮・${rawName}`;
    await channel.setName(newName.slice(0, 100));
    meta.customName = true;
    meta.lastRenamedAt = Date.now();
    await saveTempChannel(meta);
    await refreshControlMessage(channel, meta);
    return interaction.editReply({ content: `✏️ Room renamed to **${newName}**.` });
  }

  if (action === 'limit') {
    const raw = interaction.fields.getTextInputValue('room_limit').trim();
    const num = Number.parseInt(raw, 10);
    if (Number.isNaN(num) || num < 0 || num > 99) {
      return interaction.editReply({ content: '⚠️ Please enter a number between **0** and **99**.' });
    }
    await channel.setUserLimit(num);
    await refreshControlMessage(channel, meta);
    return interaction.editReply({
      content: num === 0 ? '👥 User limit set to **Unlimited**.' : `👥 User limit set to **${num}**.`
    });
  }
}

async function handleVoiceKickSelect(interaction) {
  const [, , channelId] = interaction.customId.split('_');
  const meta = await getTempChannel(channelId);
  const targetUserId = interaction.values[0];

  if (!meta || !canManageRoom(interaction.member, meta)) {
    return interaction.update({
      content: '⚠️ You do not have permission to kick from this room.',
      components: []
    });
  }

  if (targetUserId === meta.ownerId) {
    return interaction.update({
      content: '⚠️ You cannot kick the room owner.',
      components: []
    });
  }

  const targetMember = await interaction.guild.members.fetch(targetUserId).catch(() => null);
  if (!targetMember || targetMember.voice?.channelId !== channelId) {
    return interaction.update({
      content: '⚠️ That member is not currently in your voice room.',
      components: []
    });
  }

  await targetMember.voice.disconnect(`Kicked from temp VC by ${interaction.user.tag}`);
  return interaction.update({
    content: `👢 Disconnected <@${targetUserId}> from the room.`,
    components: []
  });
}

async function handleVoiceTransferSelect(interaction) {
  const [, , channelId] = interaction.customId.split('_');
  const meta = await getTempChannel(channelId);
  const channel = interaction.guild.channels.cache.get(channelId) || await interaction.guild.channels.fetch(channelId).catch(() => null);
  const targetUserId = interaction.values[0];

  if (!meta || !channel || !canManageRoom(interaction.member, meta)) {
    return interaction.update({
      content: '⚠️ You do not have permission to transfer this room.',
      components: []
    });
  }

  if (targetUserId === meta.ownerId) {
    return interaction.update({
      content: '⚠️ That member is already the room owner.',
      components: []
    });
  }

  const targetMember = await interaction.guild.members.fetch(targetUserId).catch(() => null);
  if (!targetMember || targetMember.user.bot || targetMember.voice?.channelId !== channelId) {
    return interaction.update({
      content: '⚠️ Pick a non-bot member who is currently inside this voice room.',
      components: []
    });
  }

  await transferRoomOwnership(channel, meta, targetUserId);
  return interaction.update({
    content: `👑 Ownership transferred to <@${targetUserId}>!`,
    components: []
  });
}

module.exports = {
  tempChannels,
  buildControlPanel,
  saveTempChannel,
  getTempChannel,
  deleteTempChannelRecord,
  transferRoomOwnership,
  handleVoiceButton,
  handleVoiceModal,
  handleVoiceKickSelect,
  handleVoiceTransferSelect
};
