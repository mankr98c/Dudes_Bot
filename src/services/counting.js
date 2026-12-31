const { getSettings, updateSetting } = require('../utils/settings');

const FAIL_LINES = [
  'bruh that math ain’t mathing 💀',
  'nice try, back to **1** we go! 🤡',
  'the squad trusted you... and you fumbled 😭',
  'classic skill issue! Resetting to **0**!'
];

async function handleCountingMessage(message) {
  if (!message.guild || message.author.bot) return false;
  const settings = await getSettings(message.guild.id);
  const countingId = settings.counting_channel_id;

  const isCounting = countingId
    ? message.channel.id === countingId
    : message.channel.name?.toLowerCase() === 'counting';
  if (!isCounting) return false;

  if (!countingId) {
    await updateSetting(message.guild.id, 'counting_channel_id', message.channel.id);
  }

  const text = message.content.trim();
  if (!/^\d+$/.test(text)) return false;

  const num = parseInt(text, 10);
  const current = Number(settings.counting_current || 0);
  const high = Number(settings.counting_high_score || 0);
  const lastUser = settings.counting_last_user_id;

  if (lastUser === message.author.id) {
    await message.react('❌').catch(() => {});
    await message.reply(`🚫 No double counting, <@${message.author.id}>! Count reset to **0** (next number is **1**). High score: **${high}**`).catch(() => {});
    await updateSetting(message.guild.id, 'counting_current', 0);
    await updateSetting(message.guild.id, 'counting_last_user_id', null);
    return true;
  }

  if (num !== current + 1) {
    await message.react('❌').catch(() => {});
    const quip = FAIL_LINES[Math.floor(Math.random() * FAIL_LINES.length)];
    await message.reply(`❌ <@${message.author.id}> ruined it at **${current}** (expected **${current + 1}**) — ${quip}\nNext number is **1**! High score: **${high}**`).catch(() => {});
    await updateSetting(message.guild.id, 'counting_current', 0);
    await updateSetting(message.guild.id, 'counting_last_user_id', null);
    return true;
  }

  await updateSetting(message.guild.id, 'counting_current', num);
  await updateSetting(message.guild.id, 'counting_last_user_id', message.author.id);

  if (num > high) {
    await updateSetting(message.guild.id, 'counting_high_score', num);
    await message.react('🔥').catch(() => {});
  } else if (num % 10 === 0) {
    await message.react('🎉').catch(() => {});
  } else {
    await message.react('✅').catch(() => {});
  }
  return true;
}

module.exports = { handleCountingMessage };
