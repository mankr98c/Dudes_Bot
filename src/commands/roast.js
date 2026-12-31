const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const db = require('../db');
const { getUserXP } = require('../utils/xp');
const { isAIEnabled, generateText, truncateForDiscord } = require('../utils/ai');
const { consumeShield } = require('./cyberware');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('roast')
    .setDescription('Friendly gaming-crew roast based on real server stats!')
    .addUserOption(o => o.setName('user').setDescription('Target friend to roast').setRequired(false)),

  async execute(interaction) {
    await interaction.deferReply();
    const target = interaction.options.getUser('user') || interaction.user;
    if (target.id !== interaction.user.id) {
      const blocked = await consumeShield(interaction.guildId, target.id).catch(() => false);
      if (blocked) {
        return interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(0x05FFA1)
              .setTitle('🛡️ FIREWALL SHIELD TRIGGERED!')
              .setDescription(`<@${target.id}>'s **Cyberware Shield** blocked <@${interaction.user.id}>'s roast and bounced it back into cyberspace!`)
          ]
        });
      }
    }
    const member = await interaction.guild.members.fetch(target.id).catch(() => null);
    const displayName = member?.displayName || target.username;

    const xp = await getUserXP(interaction.guildId, target.id);
    const vcHours = (Number(xp.voice_minutes || 0) / 60).toFixed(1);
    let rep = 0;
    let wins = 0;
    let losses = 0;
    let quote = '';

    if (db.isDBReady()) {
      const [rRes, mRes, qRes] = await Promise.all([
        db.query('SELECT rep FROM user_rep WHERE guild_id = $1 AND user_id = $2', [interaction.guildId, target.id]),
        db.query('SELECT result, COUNT(*)::int AS cnt FROM matches WHERE guild_id = $1 AND recorded_by = $2 GROUP BY result', [interaction.guildId, target.id]),
        db.query('SELECT content FROM quotes WHERE guild_id = $1 AND author_id = $2 ORDER BY RANDOM() LIMIT 1', [interaction.guildId, target.id])
      ]);
      rep = Number(rRes.rows[0]?.rep || 0);
      for (const row of mRes.rows) {
        if (String(row.result).toLowerCase() === 'win') wins += row.cnt;
        else if (String(row.result).toLowerCase() === 'loss') losses += row.cnt;
      }
      quote = qRes.rows[0]?.content || '';
    }

    let text;
    if (isAIEnabled()) {
      try {
        text = await generateText({
          prompt: `Write a short, hilarious, FRIENDLY (no hate, no slurs, lighthearted gamer banter) 2–3 sentence roast of "${displayName}" in THE DUDEs Discord server using these real stats:
- Level ${xp.level} (${xp.xp} XP), ${xp.messages} messages, ${vcHours}h in voice chat
- Teammate rep: ${rep}
- Logged match record: ${wins}W - ${losses}L
${quote ? `- Famous quote: "${quote}"` : ''}`,
          maxTokens: 200,
          temperature: 0.9
        });
      } catch {}
    }
    if (!text) {
      text = `${displayName} has Level **${xp.level}**, **${vcHours}h** in VC, **${rep} rep**, and a **${wins}W–${losses}L** record — honestly the lobby queue timer puts up bigger numbers than that! (Still love you though gg)`;
    }

    return interaction.editReply({
      embeds: [
        new EmbedBuilder()
          .setColor(0xE11D48)
          .setTitle(`🔥 Roasting ${displayName}`)
          .setDescription(truncateForDiscord(text, 1000))
          .setThumbnail(target.displayAvatarURL({ size: 256 }))
          .setFooter({ text: 'All love — friendly banter only!' })
      ]
    });
  }
};
