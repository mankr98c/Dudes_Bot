const {
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle
} = require('discord.js');
const { isAIEnabled, generateText, truncateForDiscord } = require('./ai');
const config = require('../config');

const FALLBACK = {
  tod: [
    'TRUTH: Who in this VC would you trust least to clutch a 1v1?',
    'DARE: Switch your Discord nickname to something embarrassing for the next 15 minutes!',
    'TRUTH: What is the worst rage-quit you have ever pulled?',
    'DARE: Call your next kill / play in the voice chat like a hyped esports caster.',
    'TRUTH: Which game do you pretend to be good at when friends invite you?',
    'DARE: Read your last 3 sent DMs or describe them using only 3 words.',
    'TRUTH: Who here has the funniest mic/background noise?',
    'DARE: Let the VC pick your next agent / legend / character!'
  ],
  nhie: [
    'Never have I ever blamed lag when it was 100% my own whiff.',
    'Never have I ever muted my mic just to rage at teammates silently.',
    'Never have I ever spent way too much money on a skin or gacha banner.',
    'Never have I ever fallen asleep while sitting in a Discord VC.',
    'Never have I ever said "one more game" and played for 3 more hours.',
    'Never have I ever backseat-gamed someone while already dead in round 1.',
    'Never have I ever stayed up past 4 AM binging an anime.',
    'Never have I ever accidentally flashed/blocked my own teammate.'
  ],
  wmlt: [
    'Who is most likely to forget to ready up for 5 straight minutes?',
    'Who is most likely to whiff an easy shot and blame their crosshair?',
    'Who is most likely to pull a 5-star on 1 single pull and flex forever?',
    'Who is most likely to fall asleep first during Movie Night?',
    'Who is most likely to carry the squad silently while everyone else yells?',
    'Who is most likely to start a 10-minute argument over Sub vs Dub?',
    'Who is most likely to accidentally jump off the map in a ranked game?',
    'Who is most likely to say "I’m literally 1 minute away" and show up 20 minutes late?'
  ]
};

const META = {
  tod: { title: '🔥 Truth or Dare', color: 0xE11D48, label: 'Truth or Dare' },
  nhie: { title: '🙅 Never Have I Ever', color: 0xA855F7, label: 'Never Have I Ever' },
  wmlt: { title: '👀 Who’s Most Likely To', color: 0x38BDF8, label: "Who's Most Likely To" }
};

function buildPartyPicker(channelId) {
  return {
    content: '🎲 **Pick a VC Party Game** — launches right inside this voice room chat!',
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`vc_pgpick_${channelId}_tod`).setLabel('Truth or Dare').setEmoji('🔥').setStyle(ButtonStyle.Danger),
        new ButtonBuilder().setCustomId(`vc_pgpick_${channelId}_nhie`).setLabel('Never Have I Ever').setEmoji('🙅').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`vc_pgpick_${channelId}_wmlt`).setLabel('Most Likely To').setEmoji('👀').setStyle(ButtonStyle.Success)
      )
    ]
  };
}

async function generatePartyPrompt(mode, playerNames = []) {
  const namesStr = playerNames.length ? playerNames.join(', ') : 'the squad';
  const instructions = {
    tod: `Generate ONE fun, clean, SFW Truth OR Dare prompt for a gaming/anime friend group in a Discord voice call (${namesStr}). Start with "TRUTH:" or "DARE:". Max 28 words. No NSFW.`,
    nhie: `Generate ONE funny, relatable, SFW "Never have I ever..." prompt tailored to gamers & anime fans in a Discord VC. Start with "Never have I ever". Max 25 words. No NSFW.`,
    wmlt: `Generate ONE hilarious, friendly, SFW "Who is most likely to..." prompt for a Discord gaming squad (${namesStr}). Start with "Who is most likely to". Max 25 words. No NSFW.`
  };

  if (isAIEnabled()) {
    try {
      const text = await generateText({
        model: config.geminiFastModel,
        prompt: instructions[mode],
        maxTokens: 90,
        temperature: 1.0,
        timeoutMs: 6000
      });
      if (text && text.trim().length > 10) return truncateForDiscord(text.trim().replace(/^["']|["']$/g, ''), 300);
    } catch {}
  }
  const pool = FALLBACK[mode] || FALLBACK.tod;
  return pool[Math.floor(Math.random() * pool.length)];
}

async function buildPartyRoundPayload(channel, mode) {
  const meta = META[mode] || META.tod;
  const humans = [...channel.members.filter(m => !m.user.bot).values()];
  const names = humans.map(m => m.displayName || m.user.username);
  const prompt = await generatePartyPrompt(mode, names);

  let desc = `### ${prompt}`;
  let allowedMentions = {};

  if (mode === 'tod' && humans.length > 0) {
    const picked = humans[Math.floor(Math.random() * humans.length)];
    desc = `🎯 **Spotlight:** <@${picked.id}>\n\n### ${prompt}`;
    allowedMentions = { users: [picked.id] };
  } else if (mode === 'wmlt' && humans.length > 0) {
    desc += `\n\n*Squad in VC: ${humans.map(m => `**${m.displayName || m.user.username}**`).join(' • ')}*`;
  }

  const embed = new EmbedBuilder()
    .setColor(meta.color)
    .setTitle(meta.title)
    .setDescription(desc)
    .setFooter({ text: `Playing in ${channel.name} • Tap below for another round!` })
    .setTimestamp();

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`vc_pgpick_${channel.id}_${mode}`).setLabel('Next Round').setEmoji('🔄').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`vc_party_${channel.id}`).setLabel('Switch Game').setEmoji('🎲').setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row], allowedMentions };
}

module.exports = { buildPartyPicker, buildPartyRoundPayload };
