const { MessageFlags, PermissionFlagsBits } = require('discord.js');
const config = require('../config');
const { getOrCreateRole } = require('../utils/roleHelper');
const {
  buildLFGEmbed,
  buildLFGComponents,
  saveLFG,
  getLFG,
  deleteLFGFromCache
} = require('../utils/lfgHelper');
const {
  handleVoiceButton,
  handleVoiceModal,
  handleVoiceKickSelect,
  handleVoiceTransferSelect
} = require('../utils/voiceControl');
const { handleEventButton } = require('../commands/event');
const { handlePollButton } = require('../commands/poll');
const { handleGiveawayButton } = require('../commands/giveaway');
const { handleTriviaButton } = require('../commands/trivia');
const { handleTicketButton } = require('../commands/tickets');
const { handleTournamentButton } = require('../commands/tournament');
const { handleTeamSplitButton } = require('../commands/teamSplit');
const { handleWatchlistButton } = require('../commands/watchlist');
const { handleTTTButton } = require('../commands/tictactoe');
const { handleDuelButton } = require('../commands/duel');
const { handleHubButton } = require('../commands/setupHub');
const { handleAnnounceModal } = require('../commands/announce');
const { handleRulesButton } = require('../commands/setupRules');
const { handleDropButton } = require('../services/dropEvents');
const { handleTopicButton } = require('../services/dailyTopic');
const { handlePredictButton } = require('../commands/predict');
const { handleReadyCheckButton } = require('../commands/readyCheck');
const { handleIntroButton, handleIntroModal } = require('../commands/intro');
const { handleDuoButton } = require('../commands/duo');
const { handleCalendarButton, handleCalendarModal } = require('../commands/calendar');
const { handlePlaylistButton, handlePlaylistSelect, handlePlaylistModal } = require('../commands/playlist');
const { handleCyberwareButton, handleCyberwareModal } = require('../commands/cyberware');
const { handleEntranceButton, handleEntranceModal } = require('../commands/entrance');
const { handleCmdRefButton, handleCmdRunButton } = require('../utils/adminCommandsPanel');
const { handleTierListButton } = require('../commands/tierlist');
const { handleStockButton } = require('../commands/stocks');
const { handleBingoSelect } = require('../commands/bingo');
const { handleShowcaseButton } = require('../commands/showcase');
const { handleMemeModal } = require('../commands/meme');
const { handleMatchmakeButton } = require('../commands/matchmake');
const { handleVcAwardButton, handleVcAwardPick } = require('../utils/vcAwards');

async function safeEphemeralReply(interaction, content) {
  const payload = { content, flags: MessageFlags.Ephemeral };
  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp(payload);
    } else {
      await interaction.reply(payload);
    }
  } catch (err) {
    if (err?.code === 10062 || err?.code === 40060) {
      console.warn(`[INTERACTION WARN] Ignored reply error (${err.code}).`);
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
    // 2. Modal Submissions (Voice room rename / limit)
    // ----------------------------------------------------
    if (interaction.isModalSubmit()) {
      if (interaction.customId.startsWith('vcmodal_')) {
        try {
          await handleVoiceModal(interaction);
        } catch (err) {
          console.error('[MODAL ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update voice room settings.');
        }
      } else if (interaction.customId.startsWith('annmodal_')) {
        try {
          await handleAnnounceModal(interaction);
        } catch (err) {
          console.error('[ANNOUNCE MODAL ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to post announcement.');
        }
      } else if (interaction.customId === 'intromodal_submit') {
        try {
          await handleIntroModal(interaction);
        } catch (err) {
          console.error('[INTRO MODAL ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to post your intro card.');
        }
      } else if (interaction.customId === 'cwmodal_title') {
        try {
          await handleCyberwareModal(interaction);
        } catch (err) {
          console.error('[CYBERWARE MODAL ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update title.');
        }
      } else if (interaction.customId === 'calmodal_add') {
        try {
          await handleCalendarModal(interaction);
        } catch (err) {
          console.error('[CALENDAR MODAL ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to add countdown.');
        }
      } else if (interaction.customId === 'plmodal_add') {
        try {
          await handlePlaylistModal(interaction);
        } catch (err) {
          console.error('[PLAYLIST MODAL ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to add track.');
        }
      } else if (interaction.customId === 'entmodal_set') {
        try {
          await handleEntranceModal(interaction);
        } catch (err) {
          console.error('[ENTRANCE MODAL ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to save entrance line.');
        }
      } else if (interaction.customId.startsWith('mememodal_')) {
        try {
          await handleMemeModal(interaction);
        } catch (err) {
          console.error('[MEME MODAL ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to render meme.');
        }
      }
      return;
    }

    // ----------------------------------------------------
    // 3. User Select Menus (Voice room kick / transfer)
    // ----------------------------------------------------
    if (interaction.isUserSelectMenu()) {
      if (interaction.customId.startsWith('vcselect_kick_')) {
        try {
          await handleVoiceKickSelect(interaction);
        } catch (err) {
          console.error('[SELECT ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to disconnect member.');
        }
      } else if (interaction.customId.startsWith('vcselect_transfer_')) {
        try {
          await handleVoiceTransferSelect(interaction);
        } catch (err) {
          console.error('[TRANSFER SELECT ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to transfer ownership.');
        }
      }
      return;
    }

    // ----------------------------------------------------
    // 3b. String Select Menus (Playlist genre filter)
    // ----------------------------------------------------
    if (interaction.isStringSelectMenu()) {
      if (interaction.customId === 'pl_filter') {
        try {
          await handlePlaylistSelect(interaction);
        } catch (err) {
          console.error('[PLAYLIST SELECT ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to filter playlist.');
        }
      } else if (interaction.customId.startsWith('bng_')) {
        try {
          await handleBingoSelect(interaction);
        } catch (err) {
          console.error('[BINGO SELECT ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update bingo card.');
        }
      }
      return;
    }

    // ----------------------------------------------------
    // 4. Button Interactions
    // ----------------------------------------------------
    if (interaction.isButton()) {
      const { customId, guild, member } = interaction;

      // A. Voice Control Panel Buttons
      if (customId.startsWith('vc_')) {
        try {
          await handleVoiceButton(interaction);
        } catch (err) {
          console.error('[VC BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update your voice room.');
        }
        return;
      }

      // B. Event RSVP Buttons
      if (customId.startsWith('event_')) {
        try {
          await handleEventButton(interaction);
        } catch (err) {
          console.error('[EVENT BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update your RSVP.');
        }
        return;
      }

      // C. Poll Voting Buttons
      if (customId.startsWith('poll_vote_')) {
        try {
          await handlePollButton(interaction);
        } catch (err) {
          console.error('[POLL BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to record your vote.');
        }
        return;
      }

      // C2. Giveaway Buttons
      if (customId === 'gw_enter') {
        try {
          await handleGiveawayButton(interaction);
        } catch (err) {
          console.error('[GIVEAWAY BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update your giveaway entry.');
        }
        return;
      }

      // C3. Trivia Buttons
      if (customId.startsWith('triv_')) {
        try {
          await handleTriviaButton(interaction);
        } catch (err) {
          console.error('[TRIVIA BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to submit trivia answer.');
        }
        return;
      }

      // C4. Ticket Buttons
      if (customId === 'ticket_open' || customId === 'ticket_close') {
        try {
          await handleTicketButton(interaction);
        } catch (err) {
          console.error('[TICKET BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to process ticket action.');
        }
        return;
      }

      // C5. Tournament Buttons
      if (customId.startsWith('tourney_')) {
        try {
          await handleTournamentButton(interaction);
        } catch (err) {
          console.error('[TOURNAMENT BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update tournament signup.');
        }
        return;
      }

      // C6. Team Split Buttons
      if (customId.startsWith('tsplit_')) {
        try {
          await handleTeamSplitButton(interaction);
        } catch (err) {
          console.error('[TEAM-SPLIT BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update team split.');
        }
        return;
      }

      // C7. Watchlist Buttons
      if (customId.startsWith('wl_watched_')) {
        try {
          await handleWatchlistButton(interaction);
        } catch (err) {
          console.error('[WATCHLIST BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update watchlist.');
        }
        return;
      }

      // C8. Tic-Tac-Toe Buttons
      if (customId.startsWith('ttt_')) {
        try {
          await handleTTTButton(interaction);
        } catch (err) {
          console.error('[TTT BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update game.');
        }
        return;
      }

      // C9. RPS Duel Buttons
      if (customId.startsWith('duel_') && !customId.startsWith('duel_done_')) {
        try {
          await handleDuelButton(interaction);
        } catch (err) {
          console.error('[DUEL BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to lock in move.');
        }
        return;
      }

      // C10. Quick-Actions Hub Buttons
      if (customId.startsWith('hub_')) {
        try {
          await handleHubButton(interaction);
        } catch (err) {
          console.error('[HUB BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to run quick action.');
        }
        return;
      }

      // C11. Rules Agree / Disagree Buttons
      if (customId === 'rules_agree' || customId === 'rules_disagree') {
        try {
          await handleRulesButton(interaction);
        } catch (err) {
          console.error('[RULES BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update your verification role. Please contact staff.');
        }
        return;
      }

      // C12. Drop-In Chat Events (Supply Drop / Boss Raid)
      if (customId.startsWith('drop_') && !customId.startsWith('drop_done_')) {
        try {
          await handleDropButton(interaction);
        } catch (err) {
          console.error('[DROP BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to process drop action.');
        }
        return;
      }

      // C13. Daily Debate / Would You Rather Buttons
      if (customId.startsWith('wyr_')) {
        try {
          await handleTopicButton(interaction);
        } catch (err) {
          console.error('[TOPIC BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to record vote.');
        }
        return;
      }

      // C14. Prediction Bet Buttons
      if (customId.startsWith('pred_')) {
        try {
          await handlePredictButton(interaction);
        } catch (err) {
          console.error('[PREDICT BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to place bet.');
        }
        return;
      }

      // C15. Ready Check Buttons
      if (customId.startsWith('rc_')) {
        try {
          await handleReadyCheckButton(interaction);
        } catch (err) {
          console.error('[READYCHECK BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update ready check.');
        }
        return;
      }

      // C16. Introduce Yourself & Wave Buttons
      if (customId.startsWith('intro_')) {
        try {
          await handleIntroButton(interaction);
        } catch (err) {
          console.error('[INTRO BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to handle intro button.');
        }
        return;
      }

      // C17. Duo Pair Accept / Decline Buttons
      if (customId.startsWith('duo_')) {
        try {
          await handleDuoButton(interaction);
        } catch (err) {
          console.error('[DUO BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update duo link.');
        }
        return;
      }

      // C18. Calendar Buttons (Remind, Add, Refresh)
      if (customId.startsWith('cal_')) {
        try {
          await handleCalendarButton(interaction);
        } catch (err) {
          console.error('[CALENDAR BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to handle calendar button.');
        }
        return;
      }

      // C19. Playlist Buttons (Upvote, Add, Random)
      if (customId.startsWith('pl_')) {
        try {
          await handlePlaylistButton(interaction);
        } catch (err) {
          console.error('[PLAYLIST BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to handle playlist button.');
        }
        return;
      }

      // C20. Cyberware Storefront Buttons
      if (customId.startsWith('cw_')) {
        try {
          await handleCyberwareButton(interaction);
        } catch (err) {
          console.error('[CYBERWARE BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to process Cyberware action.');
        }
        return;
      }

      // C21. VC Entrance Banner Buttons
      if (customId.startsWith('ent_')) {
        try {
          await handleEntranceButton(interaction);
        } catch (err) {
          console.error('[ENTRANCE BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to update entrance banner.');
        }
        return;
      }

      // C22. Admin-Core Interactive 55-Command Deck Buttons
      if (customId.startsWith('cmdref_')) {
        try {
          await handleCmdRefButton(interaction);
        } catch (err) {
          console.error('[CMDREF BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to load command info.');
        }
        return;
      }

      if (customId.startsWith('cmdrun_')) {
        try {
          await handleCmdRunButton(interaction);
        } catch (err) {
          console.error('[CMDRUN BUTTON ERROR]', err);
          await safeEphemeralReply(interaction, '⚠️ Failed to run command action.');
        }
        return;
      }

      // C23. Tier List, Stocks, Showcase, Matchmake & Post-VC Awards
      if (customId.startsWith('tl_')) {
        try { await handleTierListButton(interaction); }
        catch (err) { console.error('[TIERLIST ERROR]', err); await safeEphemeralReply(interaction, '⚠️ Failed to record tier vote.'); }
        return;
      }
      if (customId.startsWith('stk_')) {
        try { await handleStockButton(interaction); }
        catch (err) { console.error('[STOCKS ERROR]', err); await safeEphemeralReply(interaction, '⚠️ Failed to trade stock.'); }
        return;
      }
      if (customId.startsWith('sc_')) {
        try { await handleShowcaseButton(interaction); }
        catch (err) { console.error('[SHOWCASE ERROR]', err); await safeEphemeralReply(interaction, '⚠️ Failed to save rating.'); }
        return;
      }
      if (customId.startsWith('mm_')) {
        try { await handleMatchmakeButton(interaction); }
        catch (err) { console.error('[MATCHMAKE ERROR]', err); await safeEphemeralReply(interaction, '⚠️ Failed to spin up VC.'); }
        return;
      }
      if (customId.startsWith('vcawvote_')) {
        try { await handleVcAwardPick(interaction); }
        catch (err) { console.error('[VCAW PICK ERROR]', err); await safeEphemeralReply(interaction, '⚠️ Failed to record vote.'); }
        return;
      }
      if (customId.startsWith('vcaw_')) {
        try { await handleVcAwardButton(interaction); }
        catch (err) { console.error('[VCAW ERROR]', err); await safeEphemeralReply(interaction, '⚠️ Failed to open awards vote.'); }
        return;
      }

      // D. Role Picker Buttons (role_*)
      if (customId.startsWith('role_')) {
        const roleConf = config.roles[customId];
        if (!roleConf) return;

        try {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
        } catch (err) {
          if (err?.code === 10062 || err?.code === 40060) {
            console.warn(`[ROLE BUTTON WARN] Skipped deferReply (${err.code}).`);
            return;
          }
          throw err;
        }

        // Require #rules acceptance (Verified role) before adding self-assign roles
        const verifiedRole = guild.roles.cache.find(
          r => !r.managed && r.id !== guild.id && r.name.toLowerCase() === 'verified'
        );
        if (
          verifiedRole &&
          !member.roles.cache.has(verifiedRole.id) &&
          !member.permissions.has(PermissionFlagsBits.Administrator)
        ) {
          const rulesCh = guild.rulesChannelId ? `<#${guild.rulesChannelId}>` : '#rules';
          return interaction.editReply({
            content: `⚠️ Please read ${rulesCh} and click **✅ I Agree** first to unlock role selection & server channels!`
          });
        }

        const { role: targetRole } = await getOrCreateRole(guild, customId, roleConf);

        if (!targetRole) {
          return interaction.editReply({
            content: `⚠️ Could not find or create the role **${roleConf.name}**. Please verify that the bot has the **Manage Roles** permission enabled!`
          });
        }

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

      // E. LFG System Buttons
      if (customId.startsWith('lfg_')) {
        const messageId = interaction.message.id;
        const session = await getLFG(messageId);

        if (!session || session.status === 'cancelled' || session.status === 'expired') {
          return safeEphemeralReply(interaction, '⚠️ This LFG request has expired or been closed.');
        }

        const userId = interaction.user.id;

        if (customId === 'lfg_cancel') {
          if (userId !== session.hostId && !member.permissions.has(PermissionFlagsBits.ManageMessages)) {
            return safeEphemeralReply(interaction, '❌ Only the squad host can cancel this LFG request.');
          }
          session.status = 'cancelled';
          await saveLFG(session);
          await deleteLFGFromCache(messageId);
          return interaction.update({
            embeds: [buildLFGEmbed(session)],
            components: buildLFGComponents(session)
          });
        }

        if (customId === 'lfg_join') {
          if (session.members.includes(userId)) {
            return safeEphemeralReply(interaction, '⚠️ You are already in this squad!');
          }
          if (session.members.length >= session.totalCapacity) {
            return safeEphemeralReply(interaction, '⚠️ This squad is already full!');
          }

          session.members.push(userId);
          const isNowFull = session.members.length >= session.totalCapacity;
          session.status = isNowFull ? 'full' : 'open';
          await saveLFG(session);

          await interaction.update({
            embeds: [buildLFGEmbed(session)],
            components: buildLFGComponents(session)
          });

          if (isNowFull) {
            const vcNote = session.voiceChannelId
              ? `Hop into <#${session.voiceChannelId}>!`
              : 'Grab a Voice Channel in **Game VC** and hop in!';
            await interaction.followUp({
              content: `🎉 **${session.game} Squad is Full!**\nMembers: ${session.members.map(id => `<@${id}>`).join(' ')}\n${vcNote}`,
              allowedMentions: { users: session.members }
            });
          }
          return;
        }

        if (customId === 'lfg_leave') {
          if (!session.members.includes(userId)) {
            return safeEphemeralReply(interaction, '⚠️ You are not part of this squad.');
          }
          if (userId === session.hostId) {
            return safeEphemeralReply(interaction, '⚠️ You are the squad host! Use [Cancel] if you want to dismiss the squad.');
          }

          session.members = session.members.filter(id => id !== userId);
          session.status = 'open';
          await saveLFG(session);

          return interaction.update({
            embeds: [buildLFGEmbed(session)],
            components: buildLFGComponents(session)
          });
        }
      }
    }
  }
};
