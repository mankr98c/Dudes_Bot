const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getSettings } = require('../utils/settings');
const {
  GENSHIN_REGIONS,
  getNextDailyResetUnix,
  getNextWeeklyResetUnix
} = require('../utils/gameData');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('genshin')
    .setDescription('Genshin Impact redeem codes, server resets & resin calculator')
    .addSubcommand(sub =>
      sub
        .setName('timers')
        .setDescription('Show daily/weekly reset countdowns and optional resin cap time')
        .addIntegerOption(opt =>
          opt
            .setName('resin_now')
            .setDescription('Your current Original Resin (0–200) to calculate full time')
            .setMinValue(0)
            .setMaxValue(200)
            .setRequired(false)
        )
        .addStringOption(opt =>
          opt
            .setName('region')
            .setDescription('Override server region')
            .addChoices(
              { name: 'Asia (UTC+8)', value: 'asia' },
              { name: 'Europe (UTC+1)', value: 'eu' },
              { name: 'America (UTC-5)', value: 'na' }
            )
            .setRequired(false)
        )
    )
    .addSubcommand(sub =>
      sub
        .setName('codes')
        .setDescription('Fetch active Genshin Impact redeem codes')
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'timers') {
      const settings = await getSettings(interaction.guildId);
      const regionKey = interaction.options.getString('region') || settings.genshin_region || 'asia';
      const region = GENSHIN_REGIONS[regionKey] || GENSHIN_REGIONS.asia;
      const dailyUnix = getNextDailyResetUnix(regionKey);
      const weeklyUnix = getNextWeeklyResetUnix(regionKey);
      const resinNow = interaction.options.getInteger('resin_now');

      const fields = [
        { name: '📅 Daily Reset', value: `<t:${dailyUnix}:R>\n(<t:${dailyUnix}:t>)`, inline: true },
        { name: '👑 Weekly Boss Reset', value: `<t:${weeklyUnix}:R>\n(<t:${weeklyUnix}:F>)`, inline: true }
      ];

      if (resinNow !== null) {
        const missing = Math.max(0, 200 - resinNow);
        const minsLeft = missing * 8; // 1 resin per 8 minutes
        const fullUnix = Math.floor((Date.now() + minsLeft * 60 * 1000) / 1000);
        fields.push({
          name: `🌙 Resin (${resinNow}/200)`,
          value: missing === 0
            ? '⚠️ **Already capped at 200!** Spend it now!'
            : `Full (200/200) <t:${fullUnix}:R> (<t:${fullUnix}:t>)\n~${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m left`,
          inline: false
        });
      }

      const embed = new EmbedBuilder()
        .setColor(0x38BDF8)
        .setTitle(`✨ Genshin Impact Timers — ${region.label}`)
        .addFields(fields)
        .setFooter({ text: 'Change default region with /config set-genshin-region' })
        .setTimestamp();

      return interaction.reply({ embeds: [embed] });
    }

    if (sub === 'codes') {
      await interaction.deferReply();
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        const res = await fetch('https://api.ennead.cc/mihoyo/genshin/codes', { signal: controller.signal });
        clearTimeout(timeout);

        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const active = Array.isArray(data.active) ? data.active : [];

        if (active.length === 0) {
          throw new Error('No active codes returned');
        }

        const lines = active.slice(0, 12).map(c => {
          const reward = Array.isArray(c.rewards) ? c.rewards.join(', ') : (c.rewards || 'Rewards');
          const link = `https://genshin.hoyoverse.com/en/gift?code=${encodeURIComponent(c.code)}`;
          return `• **[\`${c.code}\`](${link})** — ${reward}`;
        });

        const embed = new EmbedBuilder()
          .setColor(0x38BDF8)
          .setTitle('✨ Active Genshin Impact Redeem Codes')
          .setDescription(lines.join('\n'))
          .setFooter({ text: 'Click a code to open HoYoverse Gift Redeem directly' })
          .setTimestamp();

        return interaction.editReply({ embeds: [embed] });
      } catch (err) {
        const embed = new EmbedBuilder()
          .setColor(0x38BDF8)
          .setTitle('✨ Genshin Impact Redeem Codes')
          .setDescription(
            'Could not reach the live code feed right now.\n\n' +
            '• Always-active starter code: **`GENSHINGIFT`**\n' +
            '• Redeem here: [genshin.hoyoverse.com/en/gift](https://genshin.hoyoverse.com/en/gift)'
          )
          .setTimestamp();
        return interaction.editReply({ embeds: [embed] });
      }
    }
  }
};
