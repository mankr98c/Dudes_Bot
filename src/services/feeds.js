const { EmbedBuilder } = require('discord.js');
const db = require('../db');
const { getSettings } = require('../utils/settings');

const NEWS_ROLE_NAMES = {
  valorant: 'Valorant',
  apex: 'Apex Legends',
  genshin: 'Genshin Impact',
  fortnite: 'Fortnite'
};

const NEWS_SOURCES = {
  epic_free: { label: 'Epic Games Free Games', type: 'epic_free', color: 0x00B4D8 },
  valorant: {
    label: 'Valorant News',
    type: 'rss',
    url: 'https://www.dexerto.com/valorant/feed/',
    keywords: ['valorant'],
    color: 0xFF2A6D
  },
  apex: {
    label: 'Apex Legends News',
    type: 'rss',
    url: 'https://www.dexerto.com/apex-legends/feed/',
    keywords: ['apex'],
    color: 0xFF5E00
  },
  fortnite: {
    label: 'Fortnite News',
    type: 'rss',
    url: 'https://www.dexerto.com/fortnite/feed/',
    keywords: ['fortnite'],
    color: 0x00D9FF
  },
  genshin: {
    label: 'Genshin Impact News',
    type: 'rss',
    url: 'https://www.dexerto.com/genshin-impact/feed/',
    keywords: ['genshin', 'hoyoverse', 'mihoyo'],
    color: 0x00F0FF
  }
};

async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

async function resolveAnime(title) {
  const query = `
    query ($search: String) {
      Media (search: $search, type: ANIME, sort: POPULARITY_DESC) {
        id
        title { romaji english }
        siteUrl
        coverImage { large }
        nextAiringEpisode { episode airingAt }
        status
      }
    }
  `;
  const res = await fetchWithTimeout('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables: { search: title } })
  });
  if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
  const data = await res.json();
  return data?.data?.Media || null;
}

async function checkAnimeById(mediaId) {
  const query = `
    query ($id: Int) {
      Media (id: $id, type: ANIME) {
        id
        title { romaji english }
        siteUrl
        coverImage { large }
        nextAiringEpisode { episode airingAt }
        episodes
        status
      }
    }
  `;
  const res = await fetchWithTimeout('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ query, variables: { id: Number(mediaId) } })
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data?.data?.Media || null;
}

function decodeEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\s+/g, ' ')
    .trim();
}

function parseFirstRssItem(xml) {
  // Works for both standard RSS (<item>) and Atom (<entry>, used by YouTube)
  const itemMatch = xml.match(/<item[\s\S]*?<\/item>/i) || xml.match(/<entry[\s\S]*?<\/entry>/i);
  if (!itemMatch) return null;
  const block = itemMatch[0];

  const extract = (tag) => {
    const m = block.match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`, 'i'));
    return m ? m[1].trim() : null;
  };

  let link = extract('link');
  if (!link) {
    const hrefMatch = block.match(/<link[^>]+href="([^"]+)"/i);
    if (hrefMatch) link = hrefMatch[1];
  }
  const id = extract('yt:videoId') || extract('guid') || extract('id') || link;
  const title = decodeEntities(extract('title'));
  const descRaw = extract('description') || extract('media:description') || '';
  const desc = decodeEntities(descRaw.replace(/<[^>]+>/g, '')).slice(0, 260);
  const imageMatch =
    block.match(/<media:content[^>]+url="([^"]+)"/i) ||
    block.match(/<enclosure[^>]+url="([^"]+)"/i) ||
    descRaw.match(/<img[^>]+src="([^"]+)"/i);
  const image = imageMatch ? imageMatch[1] : null;

  if (!id || !title) return null;
  return { id, title, link, desc, image };
}

async function fetchEpicFreeGames() {
  const res = await fetchWithTimeout(
    'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=en-US&country=IN&allowCountries=IN'
  );
  if (!res.ok) return null;
  const data = await res.json();
  const elements = data?.data?.Catalog?.searchStore?.elements || [];
  const freeNow = elements.filter(el => {
    const promos = el.promotions?.promotionalOffers?.[0]?.promotionalOffers || [];
    return promos.some(p => p.discountSetting?.discountPercentage === 0);
  });
  if (freeNow.length === 0) return null;
  return freeNow.slice(0, 4).map(el => ({
    id: el.id,
    title: el.title,
    desc: el.description?.slice(0, 180) || 'Free on Epic Games Store right now!',
    url: el.catalogNs?.mappings?.[0]?.pageSlug
      ? `https://store.epicgames.com/en-US/p/${el.catalogNs.mappings[0].pageSlug}`
      : 'https://store.epicgames.com/en-US/free-games',
    image: el.keyImages?.find(i => i.type === 'OfferImageWide' || i.type === 'Thumbnail')?.url || null
  }));
}

async function checkAllFeeds(client, guildIdFilter = null) {
  if (!db.isDBReady()) return 0;
  const res = guildIdFilter
    ? await db.query('SELECT * FROM tracked_feeds WHERE guild_id = $1', [guildIdFilter])
    : await db.query('SELECT * FROM tracked_feeds');

  let sentCount = 0;

  for (const feed of res.rows) {
    try {
      const channel = await client.channels.fetch(feed.channel_id).catch(() => null);
      if (!channel || !channel.isTextBased()) continue;

      if (feed.kind === 'anime') {
        const media = await checkAnimeById(feed.target);
        if (!media) continue;
        const name = media.title?.english || media.title?.romaji || feed.label;
        const nextEp = media.nextAiringEpisode;
        // Identify the most recently aired episode relative to nextAiringEpisode
        if (!nextEp) continue;
        const airedEp = nextEp.episode - 1;
        const marker = `ep-${airedEp}`;
        if (airedEp <= 0 || feed.last_item_id === marker) continue;

        if (!feed.last_item_id) {
          // Seed initial state without spamming
          await db.query('UPDATE tracked_feeds SET last_item_id = $1 WHERE id = $2', [marker, feed.id]);
          continue;
        }

        const embed = new EmbedBuilder()
          .setColor(0xA855F7)
          .setTitle(`⛩️ New Episode Out: ${name} — Ep ${airedEp}`)
          .setURL(media.siteUrl || null)
          .setDescription(`Episode **${airedEp}** is now airing! Next episode (#${nextEp.episode}) drops <t:${nextEp.airingAt}:R>.`)
          .setThumbnail(media.coverImage?.large || null)
          .setTimestamp();

        await channel.send({ embeds: [embed] });
        await db.query('UPDATE tracked_feeds SET last_item_id = $1 WHERE id = $2', [marker, feed.id]);
        sentCount++;
      } else if (feed.kind === 'youtube') {
        const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(feed.target)}`;
        const r = await fetchWithTimeout(rssUrl);
        if (!r.ok) continue;
        const item = parseFirstRssItem(await r.text());
        if (!item || feed.last_item_id === item.id) continue;

        if (!feed.last_item_id) {
          await db.query('UPDATE tracked_feeds SET last_item_id = $1 WHERE id = $2', [item.id, feed.id]);
          continue;
        }

        await channel.send({
          content: `🔴 **New upload from ${feed.label}:** **${item.title}**\n${item.link}`
        });
        await db.query('UPDATE tracked_feeds SET last_item_id = $1 WHERE id = $2', [item.id, feed.id]);
        sentCount++;
      } else if (feed.kind === 'news') {
        const src = NEWS_SOURCES[feed.target];
        if (!src) continue;

        if (src.type === 'epic_free') {
          const games = await fetchEpicFreeGames();
          if (!games || games.length === 0) continue;
          const marker = games.map(g => g.id).sort().join(',');
          if (feed.last_item_id === marker) continue;

          const embed = new EmbedBuilder()
            .setColor(src.color)
            .setTitle('🎁 Free Games on Epic Games Store!')
            .setDescription(games.map(g => `• **[${g.title}](${g.url})**\n  ${g.desc}`).join('\n\n'))
            .setThumbnail(games[0].image || null)
            .setTimestamp();
          await channel.send({ embeds: [embed] });
          await db.query('UPDATE tracked_feeds SET last_item_id = $1 WHERE id = $2', [marker, feed.id]);
          sentCount++;
        } else if (src.type === 'rss') {
          const r = await fetchWithTimeout(src.url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
          if (!r.ok) continue;
          const item = parseFirstRssItem(await r.text());
          if (!item || feed.last_item_id === item.id) continue;

          // Relevance guard: never post off-topic articles into a game channel
          if (Array.isArray(src.keywords) && src.keywords.length > 0) {
            const hay = `${item.title} ${item.desc}`.toLowerCase();
            if (!src.keywords.some(kw => hay.includes(kw))) {
              console.warn(`[FEED SKIP] Off-topic item ignored for ${feed.target}: "${item.title}"`);
              continue;
            }
          }

          if (!feed.last_item_id) {
            await db.query('UPDATE tracked_feeds SET last_item_id = $1 WHERE id = $2', [item.id, feed.id]);
            continue;
          }

          const embed = new EmbedBuilder()
            .setColor(src.color)
            .setTitle(`📰 ${src.label}: ${item.title}`)
            .setURL(item.link || null)
            .setDescription(item.desc || 'Read the full story.')
            .setThumbnail(item.image || null)
            .setTimestamp();

          const payload = { embeds: [embed] };
          const roleName = NEWS_ROLE_NAMES[feed.target];
          if (roleName && channel.guild) {
            const settings = await getSettings(feed.guild_id);
            if (settings.feed_role_pings !== false) {
              const role = channel.guild.roles.cache.find(
                r => !r.managed && r.id !== channel.guild.id && r.name.toLowerCase() === roleName.toLowerCase()
              );
              if (role) {
                payload.content = `<@&${role.id}>`;
                payload.allowedMentions = { roles: [role.id] };
              }
            }
          }
          await channel.send(payload);
          await db.query('UPDATE tracked_feeds SET last_item_id = $1 WHERE id = $2', [item.id, feed.id]);
          sentCount++;
        }
      }
    } catch (err) {
      console.warn(`[FEED WARN] Feed #${feed.id} (${feed.kind}:${feed.target}):`, err.message);
    }
  }

  return sentCount;
}

module.exports = {
  NEWS_SOURCES,
  resolveAnime,
  checkAllFeeds
};
