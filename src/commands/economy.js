const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');
const { getBalance, addCoins, setDaily, setCustomRole } = require('../utils/economyHelper');

const COLOR_PRICE = 500;
const CARD_VALS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const drawCard = () => CARD_VALS[Math.floor(Math.random() * CARD_VALS.length)];

function handValue(cards) {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (c === 'A') { total += 11; aces++; }
    else if (['J', 'Q', 'K'].includes(c)) total += 10;
    else total += Number(c);
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces--;
  }
  return total;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('economy')
    .setDescription('Coins, daily streak rewards, mini-games & custom color shop')
    .addSubcommand(sub => sub.setName('balance').setDescription('Check your coin balance & daily streak'))
    .addSubcommand(sub => sub.setName('daily').setDescription('Claim your daily coins reward'))
    .addSubcommand(sub =>
      sub
        .setName('coinflip')
        .setDescription('Bet coins on a coin flip')
        .addStringOption(o =>
          o.setName('side').setDescription('Heads or tails?').setRequired(true)
            .addChoices({ name: 'Heads', value: 'heads' }, { name: 'Tails', value: 'tails' })
        )
        .addIntegerOption(o => o.setName('bet').setDescription('Coins to bet').setRequired(true).setMinValue(10).setMaxValue(10000))
    )
    .addSubcommand(sub =>
      sub
        .setName('blackjack')
        .setDescription('Play a quick hand of blackjack against the dealer')
        .addIntegerOption(o => o.setName('bet').setDescription('Coins to bet').setRequired(true).setMinValue(10).setMaxValue(10000))
    )
    .addSubcommand(sub => sub.setName('shop').setDescription('View items available in the coin shop'))
    .addSubcommand(sub =>
      sub
        .setName('buy-color')
        .setDescription(`Buy/update a custom color role (${COLOR_PRICE} coins)`)
        .addStringOption(o => o.setName('hex').setDescription('Hex color (e.g. #FF5733)').setRequired(true))
    ),

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const { guildId, user, guild, member } = interaction;

    if (sub === 'balance') {
      const bal = await getBalance(guildId, user.id);
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xF59E0B)
            .setTitle(`💰 ${user.username}'s Wallet`)
            .addFields(
              { name: 'Coins', value: `**${Number(bal.coins).toLocaleString()}** 🪙`, inline: true },
              { name: 'Daily Streak', value: `**${bal.daily_streak || 0}** day(s) 🔥`, inline: true }
            )
        ]
      });
    }

    if (sub === 'daily') {
      const bal = await getBalance(guildId, user.id);
      const now = Date.now();
      const elapsed = now - Number(bal.last_daily_at || 0);
      const cooldown = 20 * 60 * 60 * 1000;
      if (elapsed < cooldown) {
        const nextUnix = Math.floor((Number(bal.last_daily_at) + cooldown) / 1000);
        return interaction.reply({
          content: `⏳ You already claimed today! Next daily available <t:${nextUnix}:R>.`,
          flags: MessageFlags.Ephemeral
        });
      }
      const streak = elapsed < 48 * 60 * 60 * 1000 ? Number(bal.daily_streak || 0) + 1 : 1;
      const bonus = Math.min(200, (streak - 1) * 20);
      const reward = 100 + bonus;
      const total = Number(bal.coins || 0) + reward;
      await setDaily(guildId, user.id, total, streak, now);
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0x22C55E)
            .setTitle('🎁 Daily Reward Claimed!')
            .setDescription(`+**${reward}** 🪙 (Base 100 + ${bonus} streak bonus)\n🔥 Streak: **${streak}** day(s)\nNew balance: **${total.toLocaleString()}** 🪙`)
        ]
      });
    }

    if (sub === 'coinflip') {
      const side = interaction.options.getString('side');
      const bet = interaction.options.getInteger('bet');
      const bal = await getBalance(guildId, user.id);
      if (Number(bal.coins) < bet) {
        return interaction.reply({ content: `⚠️ Not enough coins! You have **${bal.coins}** 🪙.`, flags: MessageFlags.Ephemeral });
      }
      const result = Math.random() < 0.5 ? 'heads' : 'tails';
      const won = side === result;
      const nextBal = await addCoins(guildId, user.id, won ? bet : -bet);
      return interaction.reply({
        content: `${won ? '🎉' : '😢'} Coin landed on **${result.toUpperCase()}**! You ${won ? `won **+${bet}**` : `lost **-${bet}**`} 🪙. Balance: **${nextBal.toLocaleString()}** 🪙.`
      });
    }

    if (sub === 'blackjack') {
      const bet = interaction.options.getInteger('bet');
      const bal = await getBalance(guildId, user.id);
      if (Number(bal.coins) < bet) {
        return interaction.reply({ content: `⚠️ Not enough coins! You have **${bal.coins}** 🪙.`, flags: MessageFlags.Ephemeral });
      }
      const player = [drawCard(), drawCard()];
      const dealer = [drawCard(), drawCard()];
      while (handValue(player) < 16) player.push(drawCard());
      while (handValue(dealer) < 17) dealer.push(drawCard());

      const pv = handValue(player);
      const dv = handValue(dealer);
      let delta = 0;
      let outcome = '';
      if (pv > 21) { delta = -bet; outcome = `Bust! You lost **-${bet}** 🪙`; }
      else if (dv > 21 || pv > dv) { delta = bet; outcome = `You win **+${bet}** 🪙!`; }
      else if (pv < dv) { delta = -bet; outcome = `Dealer wins! You lost **-${bet}** 🪙`; }
      else { delta = 0; outcome = 'Push (Tie)! Bet returned.'; }

      const nextBal = await addCoins(guildId, user.id, delta);
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(delta > 0 ? 0x22C55E : delta < 0 ? 0xEF4444 : 0xF59E0B)
            .setTitle('🃏 Blackjack')
            .addFields(
              { name: `Your Hand (${pv})`, value: player.join(' '), inline: true },
              { name: `Dealer Hand (${dv})`, value: dealer.join(' '), inline: true }
            )
            .setDescription(`**${outcome}**\nBalance: **${nextBal.toLocaleString()}** 🪙`)
        ]
      });
    }

    if (sub === 'shop') {
      return interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(0xA855F7)
            .setTitle('🛒 THE DUDES Coin Shop')
            .setDescription(
              `• **Custom Color Role** — **${COLOR_PRICE}** 🪙\n` +
              '  Use `/economy buy-color hex:#FF5733` to stand out in chat!'
            )
            .setFooter({ text: 'Earn coins from /economy daily, /trivia, /economy coinflip & /economy blackjack' })
        ]
      });
    }

    if (sub === 'buy-color') {
      const hex = interaction.options.getString('hex').trim().replace(/^#/, '');
      if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
        return interaction.reply({ content: '⚠️ Invalid hex color. Example: `#FF5733`', flags: MessageFlags.Ephemeral });
      }
      const bal = await getBalance(guildId, user.id);
      if (Number(bal.coins) < COLOR_PRICE) {
        return interaction.reply({
          content: `⚠️ You need **${COLOR_PRICE}** 🪙 (you have **${bal.coins}**).`,
          flags: MessageFlags.Ephemeral
        });
      }
      const colorInt = parseInt(hex, 16);
      const existingRole = bal.custom_role_id ? guild.roles.cache.get(bal.custom_role_id) : null;

      try {
        let role = existingRole;
        if (role) {
          await role.setColors({ primaryColor: colorInt });
        } else {
          role = await guild.roles.create({
            name: `${user.username}'s Color`,
            colors: { primaryColor: colorInt },
            reason: 'Purchased from THE DUDES coin shop'
          });
          await setCustomRole(guildId, user.id, role.id);
        }
        await member.roles.add(role);
        const newBal = await addCoins(guildId, user.id, -COLOR_PRICE);
        return interaction.reply({
          content: `🎨 Applied custom color **#${hex.toUpperCase()}** (${role})! Remaining balance: **${newBal.toLocaleString()}** 🪙.`,
          flags: MessageFlags.Ephemeral
        });
      } catch (err) {
        console.error('[SHOP COLOR ERROR]', err.message);
        return interaction.reply({
          content: '⚠️ Could not create/assign your color role. Make sure my bot role is near the top!',
          flags: MessageFlags.Ephemeral
        });
      }
    }
  }
};
