const { Events, EmbedBuilder, AttachmentBuilder } = require('discord.js');
const { getSettings, resolveChannel, findTextChannelByNames } = require('../utils/settings');
const { sendAuditLog, buildAuditEmbed } = require('../utils/auditLog');
const { renderWelcomeCard } = require('../utils/cardGenerator');

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member) {
    const { guild, user } = member;

    // 1. Auto-role (if configured via /config set-auto-role)
    try {
      const settings = await getSettings(guild.id);
      if (settings.auto_role_id && !user.bot) {
        const role = guild.roles.cache.get(settings.auto_role_id) || await guild.roles.fetch(settings.auto_role_id).catch(() => null);
        const botMember = guild.members.me;
        if (role && !role.managed && botMember && role.position < botMember.roles.highest.position) {
          await member.roles.add(role, 'Auto-role on join');
        }
      }
    } catch (err) {
      console.warn('[WELCOME WARN] Failed to assign auto-role:', err.message);
    }

    // 2. Welcome banner embed
    try {
      const welcomeChannel = await resolveChannel(guild, 'welcome_channel_id', ['welcome']);
      if (welcomeChannel && welcomeChannel.isTextBased()) {
        const rolesCh = findTextChannelByNames(guild, ['pick-role', 'roles', 'role-selection']);
        const rulesCh = findTextChannelByNames(guild, ['rules', 'guidelines']);

        const tips = [];
        if (rulesCh) tips.push(`1️⃣ Read ${rulesCh} and click **✅ I Agree** to unlock all channels`);
        if (rolesCh) tips.push(`2️⃣ Pick your game & interest roles in ${rolesCh}`);
        tips.push('3️⃣ Use `/lfg` or tap buttons in the **Quick Actions Hub** to squad up!');

        const embed = new EmbedBuilder()
          .setColor(0x5865F2)
          .setTitle(`👋 Welcome to ${guild.name}!`)
          .setDescription(
            `Hey <@${user.id}>, welcome to **THE DUDES**!\n` +
            `You are member **#${guild.memberCount}**.\n\n` +
            tips.join('\n')
          )
          .setThumbnail(user.displayAvatarURL({ size: 256 }))
          .setFooter({ text: 'Have fun & drop a hello!' })
          .setTimestamp();

        const files = [];
        try {
          const png = await renderWelcomeCard({
            username: user.username,
            memberCount: guild.memberCount,
            avatarUrl: user.displayAvatarURL({ extension: 'png', size: 256 }),
            serverName: guild.name
          });
          files.push(new AttachmentBuilder(png, { name: 'welcome.png' }));
          embed.setImage('attachment://welcome.png');
        } catch (cardErr) {
          console.warn('[WELCOME CARD WARN]', cardErr.message);
        }

        await welcomeChannel.send({ content: `Welcome <@${user.id}>! 🎮`, embeds: [embed], files });
      }
    } catch (err) {
      console.warn('[WELCOME WARN] Failed to send welcome embed:', err.message);
    }

    // 3. Audit log
    await sendAuditLog(
      guild,
      buildAuditEmbed({
        title: '📥 Member Joined',
        color: 0x22C55E,
        description: `<@${user.id}> (**${user.tag}**) joined the server.`,
        fields: [
          { name: 'Account Created', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true },
          { name: 'Member Count', value: `${guild.memberCount}`, inline: true }
        ],
        user
      })
    );
  }
};
