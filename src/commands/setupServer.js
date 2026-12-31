const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  MessageFlags
} = require('discord.js');
const { updateSetting } = require('../utils/settings');

const BLUEPRINT = [
  {
    name: '📌 INFORMATION',
    channels: [
      { name: 'welcome', type: ChannelType.GuildText, settingKey: 'welcome_channel_id' },
      { name: 'rules', type: ChannelType.GuildText },
      { name: 'pick-roles', type: ChannelType.GuildText },
      { name: 'announcements', type: ChannelType.GuildText, settingKey: 'news_channel_id' }
    ]
  },
  {
    name: '💬 COMMUNITY',
    channels: [
      { name: 'general', type: ChannelType.GuildText, settingKey: 'daily_checkin_channel_id' },
      { name: 'clips-and-highlights', type: ChannelType.GuildText, settingKey: 'clips_channel_id' },
      { name: 'suggestions', type: ChannelType.GuildText, settingKey: 'suggestions_channel_id' },
      { name: 'anime-stuffs', type: ChannelType.GuildText, settingKey: 'anime_channel_id' }
    ]
  },
  {
    name: '🎮 GAMING HUBS',
    channels: [
      { name: 'valorant', type: ChannelType.GuildText },
      { name: 'apex-legends', type: ChannelType.GuildText },
      { name: 'genshin-impact', type: ChannelType.GuildText },
      { name: 'fortnite', type: ChannelType.GuildText },
      { name: 'mobile-games', type: ChannelType.GuildText },
      { name: 'lfg', type: ChannelType.GuildText }
    ]
  },
  {
    name: '🔊 VOICE ROOMS',
    channels: [
      { name: '➕ Join To Create', type: ChannelType.GuildVoice },
      { name: '🎯 Valo 5-Stack', type: ChannelType.GuildVoice, userLimit: 5 },
      { name: '🪂 Apex Trios', type: ChannelType.GuildVoice, userLimit: 3 },
      { name: '🪂 Apex Duos', type: ChannelType.GuildVoice, userLimit: 2 },
      { name: '🎬 Movie Night', type: ChannelType.GuildVoice }
    ]
  },
  {
    name: '🛡️ STAFF ZONE',
    staffOnly: true,
    channels: [
      { name: 'staff-lounge', type: ChannelType.GuildText },
      { name: 'mod-logs', type: ChannelType.GuildText, settingKey: 'mod_log_channel_id' }
    ]
  }
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('setup-server')
    .setDescription('Audit or create missing THE DUDES categories & channels (non-destructive)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addBooleanOption(o =>
      o.setName('apply').setDescription('false = preview only, true = create missing channels').setRequired(false)
    ),

  async execute(interaction) {
    const apply = interaction.options.getBoolean('apply') ?? false;
    const { guild } = interaction;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const existing = await guild.channels.fetch();
    const created = [];
    const skipped = [];

    for (const cat of BLUEPRINT) {
      let category = existing.find(
        c => c && c.type === ChannelType.GuildCategory && c.name.toLowerCase().includes(cat.name.replace(/^[^\w]+/, '').trim().toLowerCase())
      );

      if (!category) {
        if (apply) {
          const overwrites = cat.staffOnly
            ? [{ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] }]
            : [];
          category = await guild.channels.create({
            name: cat.name,
            type: ChannelType.GuildCategory,
            permissionOverwrites: overwrites,
            reason: '/setup-server blueprint'
          });
          created.push(`📁 ${cat.name}`);
        } else {
          created.push(`📁 ${cat.name} _(would create)_`);
        }
      }

      for (const chDef of cat.channels) {
        const clean = chDef.name.replace(/^[^\w]+/, '').trim().toLowerCase();
        const found = existing.find(
          c => c && c.type === chDef.type && c.name.toLowerCase().includes(clean)
        );
        if (found) {
          skipped.push(found.name);
          if (apply && chDef.settingKey) {
            await updateSetting(guild.id, chDef.settingKey, found.id);
          }
          continue;
        }
        if (apply) {
          const newCh = await guild.channels.create({
            name: chDef.name,
            type: chDef.type,
            parent: category ? category.id : null,
            userLimit: chDef.userLimit || 0,
            reason: '/setup-server blueprint'
          });
          created.push(`# ${newCh.name}`);
          if (chDef.settingKey) {
            await updateSetting(guild.id, chDef.settingKey, newCh.id);
          }
        } else {
          created.push(`${chDef.type === ChannelType.GuildVoice ? '🔊' : '#'} ${chDef.name} _(would create)_`);
        }
      }
    }

    const embed = new EmbedBuilder()
      .setColor(apply ? 0x22C55E : 0x5865F2)
      .setTitle(apply ? '✅ Server Blueprint Applied' : '🔍 Server Blueprint Preview')
      .setDescription(
        created.length > 0
          ? `**${apply ? 'Created' : 'Missing'} (${created.length}):**\n${created.join('\n')}`
          : '🎉 Every recommended category & channel already exists!'
      )
      .addFields({ name: 'Already Present', value: `${skipped.length} channel(s)` })
      .setFooter({ text: apply ? 'All settings auto-linked in /config' : 'Run /setup-server apply:true to create these safely' });

    return interaction.editReply({ embeds: [embed] });
  }
};
