const { ChannelType, PermissionFlagsBits } = require('discord.js');
const config = require('../config');
const {
  buildControlPanel,
  saveTempChannel,
  getTempChannel,
  deleteTempChannelRecord
} = require('../utils/voiceControl');
const { sendAuditLog, buildAuditEmbed } = require('../utils/auditLog');
const { updateDeafenState } = require('../utils/deafenTracker');

module.exports = {
  name: 'voiceStateUpdate',
  async execute(oldState, newState) {
    const member = newState.member || oldState.member;
    const guild = newState.guild || oldState.guild;
    if (!guild || !member) return;

    // 0. Track deafened duration for 30-min Auto-AFK
    updateDeafenState(oldState, newState);

    const isJoinToCreate = (channel) => {
      if (!channel) return false;
      if (config.joinToCreateChannelId && channel.id === config.joinToCreateChannelId) {
        return true;
      }
      const lower = channel.name.toLowerCase();
      return lower.includes('join to create') || lower.includes('join-to-create');
    };

    // 1. User joins "Join to Create"
    if (newState.channelId && newState.channelId !== oldState.channelId && isJoinToCreate(newState.channel)) {
      try {
        const parentCategory = newState.channel.parent;
        const channelName = `🎮・${member.displayName}'s Room`;

        const tempChannel = await guild.channels.create({
          name: channelName.slice(0, 100),
          type: ChannelType.GuildVoice,
          parent: parentCategory ? parentCategory.id : null,
          permissionOverwrites: [
            {
              id: member.id,
              allow: [
                PermissionFlagsBits.ManageChannels,
                PermissionFlagsBits.MoveMembers,
                PermissionFlagsBits.MuteMembers,
                PermissionFlagsBits.DeafenMembers,
                PermissionFlagsBits.Connect,
                PermissionFlagsBits.ViewChannel
              ]
            }
          ]
        });

        await newState.setChannel(tempChannel);

        // Post voice control panel inside the temp VC's built-in text chat
        let controlMessageId = null;
        try {
          const panelMsg = await tempChannel.send(
            buildControlPanel(tempChannel, member.id, { isLocked: false, isHidden: false })
          );
          controlMessageId = panelMsg.id;
        } catch (panelErr) {
          console.warn('[VOICE PANEL WARN] Could not post control panel:', panelErr.message);
        }

        await saveTempChannel({
          channelId: tempChannel.id,
          guildId: guild.id,
          ownerId: member.id,
          controlMessageId,
          isLocked: false,
          isHidden: false,
          createdAt: Date.now()
        });
      } catch (err) {
        console.error('[VOICE ERROR] Failed to create or move to temporary channel:', err);
      }
    }

    // 2. User leaves a channel: clean up empty temp rooms
    if (oldState.channelId && oldState.channelId !== newState.channelId) {
      const oldChannel = oldState.channel;
      if (oldChannel && !isJoinToCreate(oldChannel)) {
        const meta = await getTempChannel(oldChannel.id);
        const isTemp = Boolean(meta) || oldChannel.name.startsWith('🎮・');
        if (isTemp && oldChannel.members.size === 0) {
          try {
            await oldChannel.delete('Temporary voice channel cleaned up');
            await deleteTempChannelRecord(oldChannel.id);
          } catch (err) {
            console.error('[VOICE ERROR] Failed to delete empty temporary channel:', err.message);
          }
        }
      }
    }

    // 3. Audit log for voice join / leave / move
    if (!member.user.bot && oldState.channelId !== newState.channelId) {
      if (!oldState.channelId && newState.channelId) {
        await sendAuditLog(
          guild,
          buildAuditEmbed({
            title: '🔊 Joined Voice Channel',
            color: 0x22C55E,
            description: `<@${member.id}> joined <#${newState.channelId}>`,
            user: member.user
          })
        );
      } else if (oldState.channelId && !newState.channelId) {
        await sendAuditLog(
          guild,
          buildAuditEmbed({
            title: '🔇 Left Voice Channel',
            color: 0xEF4444,
            description: `<@${member.id}> left <#${oldState.channelId}>`,
            user: member.user
          })
        );
      } else if (oldState.channelId && newState.channelId) {
        await sendAuditLog(
          guild,
          buildAuditEmbed({
            title: '🔀 Switched Voice Channel',
            color: 0x3B82F6,
            description: `<@${member.id}> moved from <#${oldState.channelId}> → <#${newState.channelId}>`,
            user: member.user
          })
        );
      }
    }
  }
};
