const { PermissionFlagsBits } = require('discord.js');
const db = require('../db');
const { getSettings } = require('./settings');
const { sendAuditLog, buildAuditEmbed } = require('./auditLog');
const { isAIEnabled, generateJSON } = require('./ai');
const config = require('../config');

const INVITE_REGEX = /(https?:\/\/)?(www\.)?(discord\.(gg|io|me|li)|discordapp\.com\/invite|discord\.com\/invite)\/[a-zA-Z0-9-]+/i;
const SCAM_REGEX = /(free\s*nitro|steam\s*gift|dlscord|discorcl|disc0rd|airdrop.*nitro|crypto.*giveaway|@everyone.*http)/i;
const BORDERLINE_TOXIC_REGEX = /\b(kill yourself|kys|idiot|stupid|trash|stfu|fuck you|bastard|moron|hate you|shut up)\b/i;

async function aiIsRealToxicity(content) {
  if (!isAIEnabled()) return null;
  try {
    const verdict = await generateJSON({
      model: config.geminiFastModel,
      prompt: `Classify this Discord gaming server message as genuine severe harassment/hate/self-harm threat vs. harmless friendly gaming banter.
Message: "${content.slice(0, 300).replace(/"/g, "'")}"
Return STRICT JSON: { "action": "flag" | "allow", "reason": "short 3-6 words" }`,
      maxTokens: 80,
      temperature: 0.1,
      timeoutMs: 5000
    });
    return verdict;
  } catch {
    return null;
  }
}

async function checkAutoMod(message) {
  if (!message.guild || message.author.bot || !message.member) return false;
  if (
    message.member.permissions.has(PermissionFlagsBits.ManageMessages) ||
    message.member.permissions.has(PermissionFlagsBits.Administrator)
  ) {
    return false;
  }

  const settings = await getSettings(message.guild.id);
  if (!settings.automod_enabled) return false;

  const content = message.content || '';
  let violation = null;

  if (SCAM_REGEX.test(content)) {
    violation = { rule: 'scam_link', label: 'Suspicious / Phishing message' };
  } else if (INVITE_REGEX.test(content)) {
    violation = { rule: 'invite_spam', label: 'Unauthorized Discord invite link' };
  } else if (message.mentions.users.size + message.mentions.roles.size >= 6) {
    violation = { rule: 'mass_mention', label: 'Mass mention spam (6+ mentions)' };
  } else if (isAIEnabled() && BORDERLINE_TOXIC_REGEX.test(content)) {
    const verdict = await aiIsRealToxicity(content);
    if (verdict?.action === 'flag') {
      violation = { rule: 'ai_toxicity', label: `Toxic / Harassment (${verdict.reason || 'AI flagged'})` };
    }
  }

  if (!violation) return false;

  await message.delete().catch(() => {});

  let strikeCount = 1;
  if (db.isDBReady()) {
    await db.query(
      `INSERT INTO strikes (guild_id, user_id, rule, reason, created_at) VALUES ($1,$2,$3,$4,$5)`,
      [message.guild.id, message.author.id, violation.rule, content.slice(0, 200), Date.now()]
    ).catch(() => {});

    const res = await db.query(
      `SELECT COUNT(*)::int AS cnt FROM strikes WHERE guild_id = $1 AND user_id = $2`,
      [message.guild.id, message.author.id]
    ).catch(() => null);
    if (res?.rows?.[0]) strikeCount = res.rows[0].cnt;
  }

  let timeoutNote = '';
  if (strikeCount >= 3 && message.member.moderatable) {
    await message.member.timeout(15 * 60 * 1000, `AutoMod: ${strikeCount} strikes (${violation.label})`).catch(() => {});
    timeoutNote = ' • **Auto-timed out for 15 minutes**';
  }

  const warn = await message.channel.send({
    content: `🛡️ <@${message.author.id}>, your message was removed (**${violation.label}**). Strike **#${strikeCount}**${timeoutNote}.`,
    allowedMentions: { users: [message.author.id] }
  }).catch(() => null);
  if (warn) setTimeout(() => warn.delete().catch(() => {}), 8000);

  await sendAuditLog(
    message.guild,
    buildAuditEmbed({
      title: '🛡️ AutoMod Action',
      color: 0xDC2626,
      description: `Removed message from <@${message.author.id}> in <#${message.channelId}>`,
      fields: [
        { name: 'Rule', value: violation.label, inline: true },
        { name: 'Strike #', value: `${strikeCount}`, inline: true },
        { name: 'Snippet', value: content.slice(0, 500) || '_[Empty]_' }
      ],
      user: message.author
    })
  );

  return true;
}

module.exports = { checkAutoMod };
