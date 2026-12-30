const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  MessageFlags
} = require('discord.js');
const config = require('../config');
const { getOrCreateRole, fetchRolesOnce } = require('../utils/roleHelper');

// Channel-name keyword -> config.roles key mapping
// General/shared channels (welcome, rules, pick-roles, general, announcements, lfg,
// suggestions, clips, music, Join To Create, staff) are NEVER matched or hidden.
const CHANNEL_ROLE_RULES = [
  { roleKey: 'role_valorant', keywords: ['valorant', 'valo'] },
  { roleKey: 'role_apex', keywords: ['apex'] },
  { roleKey: 'role_genshin', keywords: ['genshin'] },
  { roleKey: 'role_fortnite', keywords: ['fortnite'] },
  { roleKey: 'role_mobile', keywords: ['mobile', 'bgmi'] },
  { roleKey: 'role_anime', keywords: ['anime'] },
  { roleKey: 'role_movies', keywords: ['movie'] }
];

function matchRoleKeyForChannel(channel) {
  if (!channel) return null;
  if (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildVoice) return null;
  const lower = channel.name.toLowerCase();
  // Never gate shared/trigger/temp/staff channels
  if (
    lower.includes('join to create') ||
    lower.includes('pick-role') ||
    lower.includes('staff') ||
    lower.includes('mod-log') ||
    lower.includes('rules') ||
    lower.includes('welcome') ||
    lower.includes('announcement') ||
    lower.includes('music') ||
    channel.name.startsWith('🎮・') ||
    channel.name.startsWith('🔴・') ||
    channel.name.startsWith('🔵・')
  ) {
    return null;
  }

  for (const rule of CHANNEL_ROLE_RULES) {
    if (rule.keywords.some(k => lower.includes(k))) {
      return rule.roleKey;
    }
  }
  return null;
}

async function applyRoleVisibility(guild, { apply = false, mode = 'lock' } = {}) {
  await fetchRolesOnce(guild);
  const channels = await guild.channels.fetch();
  const botMember = guild.members.me;
  const report = [];

  for (const ch of channels.values()) {
    if (!ch) continue;
    const roleKey = matchRoleKeyForChannel(ch);
    if (!roleKey) continue;
    const roleConf = config.roles[roleKey];
    if (!roleConf) continue;

    let role = null;
    if (apply && mode === 'lock') {
      const res = await getOrCreateRole(guild, roleKey, roleConf, { refresh: false });
      role = res.role;
    } else {
      role = guild.roles.cache.find(
        r => !r.managed && r.id !== guild.id &&
        (r.name.toLowerCase() === roleConf.name.toLowerCase() ||
         (roleConf.aliases || []).some(a => a.toLowerCase() === r.name.toLowerCase()))
      );
    }

    const isVoice = ch.type === ChannelType.GuildVoice;
    const kind = isVoice ? 'VC' : 'TXT';

    if (mode === 'reset') {
      if (apply) {
        await ch.permissionOverwrites.edit(guild.roles.everyone, {
          ViewChannel: null,
          ...(isVoice ? { Connect: null } : {})
        }, { reason: '/sync-role-access reset' });
        if (role) {
          await ch.permissionOverwrites.delete(role.id, '/sync-role-access reset').catch(() => {});
        }
      }
      report.push(`🔓 \`${kind}\` **${ch.name}** → visible to everyone`);
      continue;
    }

    // Lock mode: hide from @everyone, allow matching role + bot
    if (apply) {
      if (!role) {
        report.push(`⚠️ \`${kind}\` **${ch.name}** → role **${roleConf.name}** missing`);
        continue;
      }
      await ch.permissionOverwrites.edit(guild.roles.everyone, {
        ViewChannel: false,
        ...(isVoice ? { Connect: false } : {})
      }, { reason: '/sync-role-access lock' });

      await ch.permissionOverwrites.edit(role, {
        ViewChannel: true,
        ...(isVoice ? { Connect: true, Speak: true } : {})
      }, { reason: '/sync-role-access lock' });

      if (botMember) {
        await ch.permissionOverwrites.edit(botMember.id, {
          ViewChannel: true,
          ManageChannels: true,
          ...(isVoice ? { Connect: true, MoveMembers: true } : {})
        }, { reason: '/sync-role-access lock' });
      }
    }

    report.push(`🔒 \`${kind}\` **${ch.name}** → only **@${role ? role.name : roleConf.name}**`);
  }

  return report;
}

module.exports = {
  CHANNEL_ROLE_RULES,
  matchRoleKeyForChannel,
  applyRoleVisibility,
  data: new SlashCommandBuilder()
    .setName('sync-role-access')
    .setDescription('Hide/show game & community text/VC channels based on member roles')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(o =>
      o
        .setName('mode')
        .setDescription('lock = require matching role, reset = show to everyone again')
        .addChoices(
          { name: '🔒 Lock channels by role', value: 'lock' },
          { name: '🔓 Reset (show to everyone)', value: 'reset' }
        )
        .setRequired(false)
    )
    .addBooleanOption(o =>
      o
        .setName('apply')
        .setDescription('false = preview only, true = update permissions live')
        .setRequired(false)
    ),

  async execute(interaction) {
    const mode = interaction.options.getString('mode') || 'lock';
    const apply = interaction.options.getBoolean('apply') ?? false;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const lines = await applyRoleVisibility(interaction.guild, { apply, mode });
    const embed = new EmbedBuilder()
      .setColor(mode === 'lock' ? 0x5865F2 : 0x22C55E)
      .setTitle(
        apply
          ? `✅ Role-Based Channel Visibility ${mode === 'lock' ? 'Applied' : 'Reset'}`
          : `🔍 Role-Based Channel Visibility Preview (${mode})`
      )
      .setDescription(
        lines.length > 0
          ? lines.join('\n')
          : 'No matching role-specific channels found.'
      )
      .setFooter({
        text: apply
          ? 'Admins always keep full access • Shared channels (welcome, rules, general, lfg, music) untouched'
          : 'Run with apply:true to apply these permission changes'
      });

    return interaction.editReply({ embeds: [embed] });
  }
};
