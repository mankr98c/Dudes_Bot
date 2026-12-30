const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { getSettings, updateSetting } = require('../utils/settings');

function formatTagPrefix(tag) {
  return `[${tag}] `;
}

function stripTagPrefix(displayName, tag) {
  const prefix = formatTagPrefix(tag);
  if (displayName.startsWith(prefix)) {
    return displayName.slice(prefix.length).trim();
  }
  // Also strip any previous [XXX] tag format cleanly
  return displayName.replace(/^\[[^\]]{1,8}\]\s+/, '').trim();
}

function applyTagPrefix(displayName, tag) {
  const base = stripTagPrefix(displayName, tag);
  const prefix = formatTagPrefix(tag);
  const maxBase = Math.max(1, 32 - prefix.length);
  return `${prefix}${base.slice(0, maxBase)}`;
}

module.exports = {
  formatTagPrefix,
  stripTagPrefix,
  applyTagPrefix,
  data: new SlashCommandBuilder()
    .setName('tag')
    .setDescription('Wear or remove the server clan tag prefix on your nickname')
    .addSubcommand(sub => sub.setName('on').setDescription('Add the server tag to your nickname'))
    .addSubcommand(sub => sub.setName('off').setDescription('Remove the server tag from your nickname'))
    .addSubcommand(sub =>
      sub
        .setName('set')
        .setDescription('Admin: change the server clan tag text')
        .addStringOption(o =>
          o.setName('text').setDescription('Tag text (1–6 chars, e.g. DUDE, TDS)').setRequired(true).setMinLength(1).setMaxLength(6)
        )
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const { guild, member } = interaction;
    const settings = await getSettings(guild.id);
    const tag = (settings.server_tag || 'DUDE').trim();

    if (sub === 'set') {
      if (!member.permissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({
          content: '❌ You need **Manage Server** permission to change the server tag.',
          flags: MessageFlags.Ephemeral
        });
      }
      const nextTag = interaction.options.getString('text').trim().replace(/[\[\]]/g, '').slice(0, 6);
      if (!nextTag) {
        return interaction.reply({ content: '⚠️ Please enter a valid tag (1–6 characters).', flags: MessageFlags.Ephemeral });
      }
      await updateSetting(guild.id, 'server_tag', nextTag);
      return interaction.reply({
        content: `✅ Server tag updated to **\`[${nextTag}]\`**! Members can now run \`/tag on\` to wear it.`,
        flags: MessageFlags.Ephemeral
      });
    }

    // Check if bot can edit this member's nickname
    if (member.id === guild.ownerId) {
      const example = sub === 'on' ? applyTagPrefix(member.displayName, tag) : stripTagPrefix(member.displayName, tag);
      return interaction.reply({
        content: `👑 Discord doesn't allow bots to change the **Server Owner's** nickname — you can set it manually to **\`${example}\`**!`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (!member.manageable) {
      return interaction.reply({
        content: '⚠️ I cannot edit your nickname because your role is higher than or equal to my bot role.',
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === 'on') {
      const nextNick = applyTagPrefix(member.displayName, tag);
      await member.setNickname(nextNick, `Applied server tag [${tag}]`);
      return interaction.reply({
        content: `🏷️ You're now repping the server as **\`${nextNick}\`**! Use \`/tag off\` anytime to remove it.`,
        flags: MessageFlags.Ephemeral
      });
    }

    if (sub === 'off') {
      const cleanName = stripTagPrefix(member.displayName, tag);
      const targetNick = cleanName === interaction.user.globalName || cleanName === interaction.user.username ? null : cleanName;
      await member.setNickname(targetNick, `Removed server tag [${tag}]`);
      return interaction.reply({
        content: `✅ Removed the **\`[${tag}]\`** tag from your nickname.`,
        flags: MessageFlags.Ephemeral
      });
    }
  }
};
