const { ChannelType, PermissionFlagsBits } = require('discord.js');
const config = require('../config');
const {
  buildControlPanel,
  saveTempChannel,
  getTempChannel,
  deleteTempChannelRecord,
  transferRoomOwnership
} = require('../utils/voiceControl');
const { sendAuditLog, buildAuditEmbed } = require('../utils/auditLog');
const { updateDeafenState } = require('../utils/deafenTracker');
const { resolveChannel } = require('../utils/settings');
const { setVoiceChannelStatus, buildVoiceStatusText } = require('../utils/voiceStatus');
const { maybeSendEntrance } = require('../commands/entrance');
const { buildVcAwardsComponents } = require('../utils/vcAwards');
const { EmbedBuilder } = require('discord.js');

// In-memory participant tracker for Voice Session Recaps
const sessionParticipants = new Map(); // channelId -> { startedAt, users: Set<userId>, lastName }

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
        sessionParticipants.set(tempChannel.id, {
          startedAt: Date.now(),
          users: new Set([member.id]),
          lastName: tempChannel.name
        });
      } catch (err) {
        console.error('[VOICE ERROR] Failed to create or move to temporary channel:', err);
      }
    }

    // Track participants joining an existing temp VC + custom VC entrance banner
    if (newState.channelId && !member.user?.bot) {
      const sess = sessionParticipants.get(newState.channelId);
      if (sess) {
        sess.users.add(member.id);
        if (newState.channel?.name) sess.lastName = newState.channel.name;
      }
      if (newState.channelId !== oldState.channelId && newState.channelId !== guild.afkChannelId) {
        maybeSendEntrance(newState.channel, member).catch(() => {});
      }
    }

    // 2. User leaves a channel: clean up empty temp rooms OR auto-transfer ownership
    if (oldState.channelId && oldState.channelId !== newState.channelId) {
      const oldChannel = oldState.channel;
      if (oldChannel && !isJoinToCreate(oldChannel)) {
        const meta = await getTempChannel(oldChannel.id);
        const isTemp = Boolean(meta) || oldChannel.name.startsWith('🎮・');
        if (isTemp) {
          const remainingHumans = [...oldChannel.members.values()].filter(m => !m.user.bot);
          if (oldChannel.members.size === 0 || (meta && remainingHumans.length === 0)) {
            if (oldChannel.members.size === 0) {
              try {
                // Voice Session Recap if session lasted >= 15 minutes
                const sess = sessionParticipants.get(oldChannel.id);
                const startedAt = sess?.startedAt || meta?.createdAt || 0;
                const mins = startedAt ? Math.round((Date.now() - startedAt) / 60000) : 0;
                const squadIds = sess ? [...sess.users] : [];
                sessionParticipants.delete(oldChannel.id);

                if (mins >= 15 && squadIds.length >= 1) {
                  const recapCh = await resolveChannel(guild, 'daily_checkin_channel_id', ['general']);
                  if (recapCh) {
                    const hrs = Math.floor(mins / 60);
                    const durText = hrs > 0 ? `${hrs}h ${mins % 60}m` : `${mins}m`;
                    const awardId = String(Date.now()) + Math.floor(Math.random() * 100);
                    const components = squadIds.length >= 2 ? buildVcAwardsComponents(awardId, squadIds) : [];
                    await recapCh.send({
                      embeds: [
                        new EmbedBuilder()
                          .setColor(0x5865F2)
                          .setTitle('🎙️ Voice Session Recap')
                          .setDescription(
                            `**Room:** ${sess?.lastName || oldChannel.name}\n` +
                            `**Duration:** **${durText}**\n` +
                            `**Squad (${squadIds.length}):** ${squadIds.slice(0, 12).map(id => `<@${id}>`).join(', ')}` +
                            (squadIds.length >= 2 ? '\n\n👇 **Vote for Post-VC Awards** (+50 🪙 each)!' : '')
                          )
                          .setFooter({ text: 'GGs! Room cleaned up automatically.' })
                          .setTimestamp()
                      ],
                      components
                    }).catch(() => {});
                  }
                }

                await oldChannel.delete('Temporary voice channel cleaned up');
                await deleteTempChannelRecord(oldChannel.id);
              } catch (err) {
                console.error('[VOICE ERROR] Failed to delete empty temporary channel:', err.message);
              }
            }
          } else if (meta && member.id === meta.ownerId && remainingHumans.length > 0) {
            const nextOwner = remainingHumans[0];
            await transferRoomOwnership(
              oldChannel,
              meta,
              nextOwner.id,
              `👑 <@${member.id}> left — <@${nextOwner.id}> is now the room owner!`
            );
          }
        }
      }
    }

    // 3. Live Voice Channel Status subtitle (e.g. "🔊 3 members vibing")
    if (oldState.channelId !== newState.channelId) {
      if (newState.channel && !isJoinToCreate(newState.channel)) {
        setVoiceChannelStatus(newState.channelId, buildVoiceStatusText(newState.channel)).catch(() => {});
      }
      if (oldState.channel && !isJoinToCreate(oldState.channel) && oldState.channel.members.size > 0) {
        setVoiceChannelStatus(oldState.channelId, buildVoiceStatusText(oldState.channel)).catch(() => {});
      }
    }

    // 4. Audit log for voice join / leave / move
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
