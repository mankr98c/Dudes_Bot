const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const db = require('../db');
const { getBadgesForUser } = require('../utils/badges');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('profile')
    .setDescription('Save or view gamer IDs (Riot, Apex, Genshin, Fortnite, BGMI)')
    .addSubcommand(sub =>
      sub
        .setName('view')
        .setDescription('View a member’s gamer profile card')
        .addUserOption(o => o.setName('user').setDescription('Member to view (defaults to you)').setRequired(false))
    )
    .addSubcommand(sub =>
      sub
        .setName('set')
        .setDescription('Update your gamer IDs (only fills the fields you provide)')
        .addStringOption(o => o.setName('riot_id').setDescription('Valorant / Riot ID (e.g. MANKY#IND)').setRequired(false))
        .addStringOption(o => o.setName('apex_id').setDescription('Apex Legends / EA / Steam tag').setRequired(false))
        .addStringOption(o => o.setName('genshin_uid').setDescription('Genshin Impact UID').setRequired(false))
        .addStringOption(o => o.setName('fortnite_id').setDescription('Fortnite Epic Display Name').setRequired(false))
        .addStringOption(o => o.setName('bgmi_id').setDescription('BGMI Character ID').setRequired(false))
        .addStringOption(o => o.setName('bio').setDescription('Short gamer bio / main / rank').setRequired(false))
    )
    .addSubcommand(sub =>
      sub.setName('clear').setDescription('Delete your saved gamer profile')
    ),

  async execute(interaction) {
    if (!db.isDBReady()) {
      return interaction.reply({
        content: '⚠️ Database is not connected right now — profiles require PostgreSQL.',
        flags: MessageFlags.Ephemeral
      });
    }

    const sub = interaction.options.getSubcommand();

    if (sub === 'clear') {
      await db.query('DELETE FROM user_profiles WHERE guild_id = $1 AND user_id = $2', [
        interaction.guildId,
        interaction.user.id
      ]);
      return interaction.reply({ content: '🗑️ Your gamer profile has been cleared.', flags: MessageFlags.Ephemeral });
    }

    if (sub === 'set') {
      const updates = {
        riot_id: interaction.options.getString('riot_id'),
        apex_id: interaction.options.getString('apex_id'),
        genshin_uid: interaction.options.getString('genshin_uid'),
        fortnite_id: interaction.options.getString('fortnite_id'),
        bgmi_id: interaction.options.getString('bgmi_id'),
        bio: interaction.options.getString('bio')
      };

      const existingRes = await db.query(
        'SELECT * FROM user_profiles WHERE guild_id = $1 AND user_id = $2',
        [interaction.guildId, interaction.user.id]
      );
      const ex = existingRes.rows[0] || {};

      const merged = {
        riot_id: updates.riot_id ?? ex.riot_id ?? null,
        apex_id: updates.apex_id ?? ex.apex_id ?? null,
        genshin_uid: updates.genshin_uid ?? ex.genshin_uid ?? null,
        fortnite_id: updates.fortnite_id ?? ex.fortnite_id ?? null,
        bgmi_id: updates.bgmi_id ?? ex.bgmi_id ?? null,
        bio: updates.bio ?? ex.bio ?? null
      };

      await db.query(
        `INSERT INTO user_profiles (guild_id, user_id, riot_id, apex_id, genshin_uid, fortnite_id, bgmi_id, bio, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (guild_id, user_id)
         DO UPDATE SET
           riot_id = EXCLUDED.riot_id,
           apex_id = EXCLUDED.apex_id,
           genshin_uid = EXCLUDED.genshin_uid,
           fortnite_id = EXCLUDED.fortnite_id,
           bgmi_id = EXCLUDED.bgmi_id,
           bio = EXCLUDED.bio,
           updated_at = EXCLUDED.updated_at`,
        [
          interaction.guildId,
          interaction.user.id,
          merged.riot_id,
          merged.apex_id,
          merged.genshin_uid,
          merged.fortnite_id,
          merged.bgmi_id,
          merged.bio,
          Date.now()
        ]
      );

      return interaction.reply({
        content: '✅ Profile updated! Use `/profile view` to show it off.',
        flags: MessageFlags.Ephemeral
      });
    }

    const user = interaction.options.getUser('user') || interaction.user;
    const res = await db.query(
      'SELECT * FROM user_profiles WHERE guild_id = $1 AND user_id = $2',
      [interaction.guildId, user.id]
    );
    const p = res.rows[0];
    if (!p) {
      return interaction.reply({
        content: `🎮 **${user.username}** hasn’t set up a gamer profile yet. Use \`/profile set\`!`,
        flags: MessageFlags.Ephemeral
      });
    }

    const fields = [];
    if (p.riot_id) fields.push({ name: '🎯 Riot / Valorant ID', value: `\`${p.riot_id}\``, inline: true });
    if (p.apex_id) fields.push({ name: '🪂 Apex Legends', value: `\`${p.apex_id}\``, inline: true });
    if (p.genshin_uid) fields.push({ name: '✨ Genshin UID', value: `\`${p.genshin_uid}\``, inline: true });
    if (p.fortnite_id) fields.push({ name: '🏆 Fortnite Epic ID', value: `\`${p.fortnite_id}\``, inline: true });
    if (p.bgmi_id) fields.push({ name: '📱 BGMI ID', value: `\`${p.bgmi_id}\``, inline: true });

    const badges = await getBadgesForUser(interaction.guildId, user.id);
    if (badges.length) {
      fields.push({ name: '🎖️ Badges', value: badges.join(' • '), inline: false });
    }

    const embed = new EmbedBuilder()
      .setColor(0x00B4D8)
      .setTitle(`🎮 ${user.username}'s Gamer Card`)
      .setThumbnail(user.displayAvatarURL({ size: 256 }))
      .setDescription(p.bio || 'Ready to squad up!')
      .addFields(fields.length > 0 ? fields : [{ name: 'IDs', value: '_No game IDs added yet_' }])
      .setFooter({ text: 'Update yours anytime with /profile set' })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }
};
