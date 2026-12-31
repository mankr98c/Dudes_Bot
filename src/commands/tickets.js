const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  AttachmentBuilder,
  MessageFlags
} = require('discord.js');
const db = require('../db');
const { getSettings, updateSetting } = require('../utils/settings');
const { sendAuditLog, buildAuditEmbed } = require('../utils/auditLog');
const { isAIEnabled, generateText, truncateForDiscord } = require('../utils/ai');
const config = require('../config');

async function handleTicketButton(interaction) {
  const { customId, guild, member, user, channel } = interaction;

  if (customId === 'ticket_open') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // Prevent duplicate open tickets
    if (db.isDBReady()) {
      const existing = await db.query(
        `SELECT channel_id FROM tickets WHERE guild_id = $1 AND user_id = $2 AND status = 'open' LIMIT 1`,
        [guild.id, user.id]
      );
      if (existing.rows[0]) {
        const ch = guild.channels.cache.get(existing.rows[0].channel_id);
        if (ch) {
          return interaction.editReply({ content: `⚠️ You already have an open ticket: ${ch}` });
        }
      }
    }

    const settings = await getSettings(guild.id);
    const safeName = user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'user';

    const overwrites = [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles
        ]
      },
      {
        id: guild.members.me.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ReadMessageHistory
        ]
      }
    ];
    if (settings.ticket_staff_role_id) {
      overwrites.push({
        id: settings.ticket_staff_role_id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory
        ]
      });
    }

    const ticketChannel = await guild.channels.create({
      name: `ticket-${safeName}`,
      type: ChannelType.GuildText,
      parent: settings.ticket_category_id || null,
      permissionOverwrites: overwrites,
      reason: `Ticket opened by ${user.tag}`
    });

    if (db.isDBReady()) {
      await db.query(
        `INSERT INTO tickets (channel_id, guild_id, user_id, topic, status, created_at)
         VALUES ($1,$2,$3,'support','open',$4)`,
        [ticketChannel.id, guild.id, user.id, Date.now()]
      );
    }

    const closeRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('ticket_close')
        .setLabel('Close Ticket')
        .setEmoji('🔒')
        .setStyle(ButtonStyle.Danger)
    );

    const staffMention = settings.ticket_staff_role_id ? ` <@&${settings.ticket_staff_role_id}>` : '';
    await ticketChannel.send({
      content: `<@${user.id}>${staffMention}`,
      embeds: [
        new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle('🎫 Support / Report Ticket')
          .setDescription('Describe your issue, report, or tournament question here.\nClick **Close Ticket** when finished — a transcript will be saved to mod logs.')
          .setTimestamp()
      ],
      components: [closeRow]
    });

    return interaction.editReply({ content: `✅ Ticket created: ${ticketChannel}` });
  }

  if (customId === 'ticket_close') {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // Build transcript from last 100 messages
    const fetched = await channel.messages.fetch({ limit: 100 }).catch(() => null);
    const lines = fetched
      ? [...fetched.values()].reverse().map(m =>
          `[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content || (m.attachments.size ? '[attachment]' : '[embed]')}`
        )
      : ['(Could not fetch messages)'];

    const transcriptText = lines.join('\n');
    const transcript = Buffer.from(transcriptText, 'utf8');
    const attachment = new AttachmentBuilder(transcript, { name: `${channel.name}-transcript.txt` });

    // Optional 3-line AI ticket summary
    let aiSummary = '';
    if (isAIEnabled() && lines.length > 1) {
      try {
        aiSummary = await generateText({
          model: config.geminiFastModel,
          prompt: `Summarize this Discord support ticket in exactly 3 short bullet points (Issue, Key details, Outcome):\n\n${transcriptText.slice(-8000)}`,
          maxTokens: 200,
          temperature: 0.3,
          timeoutMs: 8000
        });
      } catch {}
    }

    if (db.isDBReady()) {
      await db.query(`UPDATE tickets SET status = 'closed', closed_at = $1 WHERE channel_id = $2`, [Date.now(), channel.id]);
    }

    await sendAuditLog(
      guild,
      buildAuditEmbed({
        title: '🔒 Ticket Closed',
        color: 0xEF4444,
        description:
          `Ticket **#${channel.name}** closed by <@${member.id}>. Transcript attached below.` +
          (aiSummary ? `\n\n**🤖 AI Summary:**\n${truncateForDiscord(aiSummary, 1000)}` : ''),
        user
      })
    );

    const settings = await getSettings(guild.id);
    if (settings.mod_log_channel_id) {
      const logCh = guild.channels.cache.get(settings.mod_log_channel_id);
      if (logCh) {
        await logCh.send({ content: `📄 Transcript for **#${channel.name}**`, files: [attachment] }).catch(() => {});
      }
    }

    await interaction.editReply({ content: '🔒 Closing ticket in 3 seconds...' });
    setTimeout(() => channel.delete(`Ticket closed by ${user.tag}`).catch(() => {}), 3000);
  }
}

module.exports = {
  handleTicketButton,
  data: new SlashCommandBuilder()
    .setName('setup-tickets')
    .setDescription('Post a Support / Report ticket panel with button creation')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addChannelOption(o =>
      o.setName('category').setDescription('Category to place ticket channels in').addChannelTypes(ChannelType.GuildCategory).setRequired(false)
    )
    .addRoleOption(o =>
      o.setName('staff_role').setDescription('Staff role that can view & respond to tickets').setRequired(false)
    ),

  async execute(interaction) {
    const category = interaction.options.getChannel('category');
    const staffRole = interaction.options.getRole('staff_role');

    if (category) await updateSetting(interaction.guildId, 'ticket_category_id', category.id);
    if (staffRole) await updateSetting(interaction.guildId, 'ticket_staff_role_id', staffRole.id);

    const embed = new EmbedBuilder()
      .setColor(0x5865F2)
      .setTitle('🎫 THE DUDES — Support & Reports')
      .setDescription(
        'Need help, want to report a player, or have a tournament question?\n\n' +
        'Click **Open Ticket** below to start a private chat with the staff team.'
      )
      .setFooter({ text: 'Transcripts are saved automatically when closed' });

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('ticket_open')
        .setLabel('Open Ticket')
        .setEmoji('🎫')
        .setStyle(ButtonStyle.Primary)
    );

    await interaction.channel.send({ embeds: [embed], components: [row] });
    return interaction.reply({ content: '✅ Ticket panel posted!', flags: MessageFlags.Ephemeral });
  }
};
