const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  PermissionFlagsBits
} = require('discord.js');
const config = require('../config');
const { activeLFGs } = require('../commands/lfg');
const { getOrCreateRole } = require('../utils/roleHelper');

async function safeEphemeralReply(interaction, content) {
  const payload = { content, flags: MessageFlags.Ephemeral };
  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp(payload);
    } else {
      await interaction.reply(payload);
    }
  } catch (err) {
    // Ignore expired/unknown interaction errors (10062)
    if (err?.code === 10062) {
      console.warn('[INTERACTION WARN] Interaction expired before a reply could be sent.');
    } else {
      console.error('[INTERACTION REPLY ERROR]', err);
    }
  }
}

module.exports = {
  name: 'interactionCreate',
  async execute(interaction, client) {
    // ----------------------------------------------------
    // 1. Slash Command Handling
    // ----------------------------------------------------
    if (interaction.isChatInputCommand()) {
      const command = client.commands.get(interaction.commandName);
      if (!command) return;

      try {
        await command.execute(interaction);
      } catch (error) {
        console.error(`[COMMAND ERROR] /${interaction.commandName}:`, error);
        await safeEphemeralReply(interaction, '⚠️ There was an error while executing this command!');
      }
      return;
    }

    // ----------------------------------------------------
    // 2. Button Interaction Handling
    // ----------------------------------------------------
    if (interaction.isButton()) {
      const { customId, guild, member } = interaction;

      // ------------------------------------
      // A. Role Picker Buttons (role_*)
      // ------------------------------------
      if (customId.startsWith('role_')) {
        const roleConf = config.roles[customId];
        if (!roleConf) return;

        // Acknowledge immediately so role fetch/creation can't hit Discord's 3s timeout
        try {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        } catch (err) {
          if (err?.code === 10062) {
            console.warn('[ROLE BUTTON WARN] Interaction expired before deferReply.');
            return;
          }
          throw err;
        }

        // Find or auto-create role on demand
        const { role: targetRole } = await getOrCreateRole(guild, customId, roleConf);

        if (!targetRole) {
          return interaction.editReply({
            content: `⚠️ Could not find or create the role **${roleConf.name}**. Please verify that the bot has the **Manage Roles** permission enabled!`
          });
        }

        // Check bot role hierarchy & managed status
        if (targetRole.managed) {
          return interaction.editReply({
            content: `⚠️ The **${targetRole.name}** role is managed by an integration/bot and cannot be assigned manually.`
          });
        }
        const botMember = guild.members.me;
        if (targetRole.position >= botMember.roles.highest.position) {
          return interaction.editReply({
            content: `⚠️ I cannot assign the **${targetRole.name}** role because it is higher than or equal to my bot role in Server Settings > Roles. Move my bot role above it!`
          });
        }

        // Toggle role
        try {
          if (member.roles.cache.has(targetRole.id)) {
            await member.roles.remove(targetRole);
            return interaction.editReply({
              content: `❌ Removed the **${targetRole.name}** role. You will no longer receive notifications for it.`
            });
          } else {
            await member.roles.add(targetRole);
            return interaction.editReply({
              content: `✅ Added the **${targetRole.name}** role! You're all set to receive notifications.`
            });
          }
        } catch (err) {
          console.error(
            `[ROLE ERROR] Failed to update role "${targetRole.name}" (${targetRole.id}, managed=${targetRole.managed}, pos=${targetRole.position}, botPos=${botMember?.roles?.highest?.position}):`,
            err
          );
          return interaction.editReply({
            content: `⚠️ Failed to update the **${targetRole.name}** role. Please check my bot permissions and role position.`
          });
        }
      }

      // ------------------------------------
      // B. LFG System Buttons
      // ------------------------------------
      if (customId.startsWith('lfg_')) {
        const messageId = interaction.message.id;
        const session = activeLFGs.get(messageId);

        if (!session) {
          return safeEphemeralReply(interaction, '⚠️ This LFG request has expired or the bot was restarted.');
        }

        const userId = interaction.user.id;

        // --- LFG CANCEL ---
        if (customId === 'lfg_cancel') {
          if (userId !== session.hostId && !member.permissions.has(PermissionFlagsBits.ManageMessages)) {
            return safeEphemeralReply(interaction, '❌ Only the squad host can cancel this LFG request.');
          }

          const cancelledEmbed = EmbedBuilder.from(interaction.message.embeds[0])
            .setColor(0x7f8c8d)
            .setTitle(`❌ [CANCELLED] ${session.game} LFG`)
            .setDescription(`This LFG request was cancelled by <@${userId}>.`);

          activeLFGs.delete(messageId);

          return interaction.update({
            embeds: [cancelledEmbed],
            components: []
          });
        }

        // --- LFG JOIN ---
        if (customId === 'lfg_join') {
          if (session.members.includes(userId)) {
            return safeEphemeralReply(interaction, '⚠️ You are already in this squad!');
          }

          if (session.members.length >= session.totalCapacity) {
            return safeEphemeralReply(interaction, '⚠️ This squad is already full!');
          }

          session.members.push(userId);
          const remaining = session.totalCapacity - session.members.length;

          const memberListText = session.members
            .map((id, index) => `${index + 1}. <@${id}>${id === session.hostId ? ' (Host)' : ''}`)
            .join('\n');

          const isNowFull = remaining === 0;

          const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
            .setFields(
              { name: '👑 Party Host', value: `<@${session.hostId}>`, inline: true },
              { name: '🎯 Needed Slots', value: isNowFull ? '✅ **FULL**' : `**${remaining}** player(s)`, inline: true },
              { name: '🕹️ Activity / Rank', value: session.activity, inline: true },
              { name: `👥 Current Squad (${session.members.length}/${session.totalCapacity})`, value: memberListText },
              { name: '📝 Notes', value: session.note }
            );

          if (isNowFull) {
            updatedEmbed.setColor(0x5865f2);
            // Disable join button
            const disabledRow = new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setCustomId('lfg_join')
                .setLabel('Squad Full')
                .setEmoji('🔒')
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(true),
              new ButtonBuilder()
                .setCustomId('lfg_leave')
                .setLabel('Leave Squad')
                .setEmoji('🟡')
                .setStyle(ButtonStyle.Secondary),
              new ButtonBuilder()
                .setCustomId('lfg_cancel')
                .setLabel('Cancel')
                .setEmoji('🔴')
                .setStyle(ButtonStyle.Danger)
            );

            await interaction.update({
              embeds: [updatedEmbed],
              components: [disabledRow]
            });

            // Announce in channel
            return interaction.followUp({
              content: `🎉 **${session.game} Squad is Full!**\nMembers: ${session.members.map(id => `<@${id}>`).join(' ')}\nGrab a Voice Channel in **Game VC** and hop in!`
            });
          }

          return interaction.update({
            embeds: [updatedEmbed]
          });
        }

        // --- LFG LEAVE ---
        if (customId === 'lfg_leave') {
          if (!session.members.includes(userId)) {
            return safeEphemeralReply(interaction, '⚠️ You are not part of this squad.');
          }

          if (userId === session.hostId) {
            return safeEphemeralReply(interaction, '⚠️ You are the squad host! Use [Cancel] if you want to dismiss the squad.');
          }

          session.members = session.members.filter(id => id !== userId);
          const remaining = session.totalCapacity - session.members.length;

          const memberListText = session.members
            .map((id, index) => `${index + 1}. <@${id}>${id === session.hostId ? ' (Host)' : ''}`)
            .join('\n');

          const updatedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
            .setColor(0x00d26a)
            .setFields(
              { name: '👑 Party Host', value: `<@${session.hostId}>`, inline: true },
              { name: '🎯 Needed Slots', value: `**${remaining}** player(s)`, inline: true },
              { name: '🕹️ Activity / Rank', value: session.activity, inline: true },
              { name: `👥 Current Squad (${session.members.length}/${session.totalCapacity})`, value: memberListText },
              { name: '📝 Notes', value: session.note }
            );

          // Restore normal row
          const activeRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId('lfg_join')
              .setLabel('Join Squad')
              .setEmoji('🟢')
              .setStyle(ButtonStyle.Success),
            new ButtonBuilder()
              .setCustomId('lfg_leave')
              .setLabel('Leave Squad')
              .setEmoji('🟡')
              .setStyle(ButtonStyle.Secondary),
            new ButtonBuilder()
              .setCustomId('lfg_cancel')
              .setLabel('Cancel')
              .setEmoji('🔴')
              .setStyle(ButtonStyle.Danger)
          );

          return interaction.update({
            embeds: [updatedEmbed],
            components: [activeRow]
          });
        }
      }
    }
  }
};
