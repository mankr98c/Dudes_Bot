const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require('discord.js');
const db = require('../db');
const { getUserXP, xpForLevel, progressBar } = require('../utils/xp');
const { getBadgesForUser } = require('../utils/badges');
const { renderRankCard } = require('../utils/cardGenerator');
const { getCyberware } = require('./cyberware');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('rank')
    .setDescription('View your or another member’s PNG rank card, XP & badges')
    .addUserOption(opt =>
      opt.setName('user').setDescription('Member to check (defaults to you)').setRequired(false)
    ),

  async execute(interaction) {
    await interaction.deferReply();
    const user = interaction.options.getUser('user') || interaction.user;
    const data = await getUserXP(interaction.guildId, user.id);

    let rankText = 'Unranked';
    if (db.isDBReady() && Number(data.xp) > 0) {
      const res = await db.query(
        'SELECT COUNT(*) + 1 AS rank FROM user_xp WHERE guild_id = $1 AND xp > $2',
        [interaction.guildId, Number(data.xp)]
      );
      if (res.rows[0]) rankText = `#${res.rows[0].rank}`;
    }

    const level = Number(data.level || 0);
    const currentXP = Number(data.xp || 0);
    const floorXP = xpForLevel(level);
    const nextXP = xpForLevel(level + 1);
    const intoLevel = Math.max(0, currentXP - floorXP);
    const needed = Math.max(1, nextXP - floorXP);
    const voiceHours = (Number(data.voice_minutes || 0) / 60).toFixed(1);
    const badges = await getBadgesForUser(interaction.guildId, user.id, data);
    const cw = await getCyberware(interaction.guildId, user.id).catch(() => null);

    try {
      const png = await renderRankCard({
        username: user.username,
        customTitle: cw?.custom_title || null,
        level,
        rankText,
        currentXP,
        intoLevel,
        needed,
        messages: Number(data.messages || 0),
        voiceHours,
        badges,
        avatarUrl: user.displayAvatarURL({ extension: 'png', size: 256 })
      });
      return interaction.editReply({ files: [new AttachmentBuilder(png, { name: 'rank-card.png' })] });
    } catch (err) {
      console.warn('[RANK CARD FALLBACK]', err.message);
      const bar = progressBar(intoLevel, needed, 14);
      const embed = new EmbedBuilder()
        .setColor(0x5865F2)
        .setTitle(`🏅 ${user.username}'s Rank Card`)
        .setThumbnail(user.displayAvatarURL({ size: 256 }))
        .addFields(
          { name: '🏆 Rank', value: `**${rankText}**`, inline: true },
          { name: '⭐ Level', value: `**${level}**`, inline: true },
          { name: '✨ Total XP', value: `**${currentXP.toLocaleString()}**`, inline: true },
          { name: '📊 Progress to Next Level', value: `\`${bar}\` ${intoLevel}/${needed} XP` },
          { name: '💬 Messages', value: `**${Number(data.messages || 0)}**`, inline: true },
          { name: '🎙️ Voice Time', value: `**${voiceHours} hrs** (${Number(data.voice_minutes || 0)}m)`, inline: true },
          { name: '🎖️ Badges', value: badges.length ? badges.join(' • ') : '_Keep chatting & gaming to unlock badges!_' }
        )
        .setFooter({ text: 'THE DUDES • Chat & VC Leveling' })
        .setTimestamp();
      return interaction.editReply({ embeds: [embed] });
    }
  }
};
