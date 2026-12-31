const { Resvg } = require('@resvg/resvg-js');

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function fetchAvatarDataUri(url) {
  if (!url) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || 'image/png';
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${ct};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

function renderSvgToPng(svg) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'original' },
    font: { loadSystemFonts: true }
  });
  return resvg.render().asPng();
}

async function renderWelcomeCard({ username, memberCount, avatarUrl, serverName = 'THE DUDEs' }) {
  const avatar = await fetchAvatarDataUri(avatarUrl);
  const safeName = escXml(String(username || 'Player').slice(0, 22));
  const safeServer = escXml(String(serverName || 'THE DUDEs').slice(0, 24));

  const avatarEl = avatar
    ? `<image href="${avatar}" x="56" y="70" width="180" height="180" clip-path="url(#avClip)" preserveAspectRatio="xMidYMid slice" />`
    : `<circle cx="146" cy="160" r="90" fill="#1e293b" /><text x="146" y="176" text-anchor="middle" font-family="sans-serif" font-size="64" font-weight="700" fill="#e2e8f0">${safeName.charAt(0).toUpperCase()}</text>`;

  const svg = `
  <svg width="900" height="320" viewBox="0 0 900 320" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#0b1020" />
        <stop offset="55%" stop-color="#141a33" />
        <stop offset="100%" stop-color="#1e1336" />
      </linearGradient>
      <linearGradient id="ring" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#38bdf8" />
        <stop offset="50%" stop-color="#5865f2" />
        <stop offset="100%" stop-color="#e11d48" />
      </linearGradient>
      <clipPath id="avClip"><circle cx="146" cy="160" r="90" /></clipPath>
    </defs>
    <rect width="900" height="320" rx="26" fill="url(#bg)" />
    <rect x="3" y="3" width="894" height="314" rx="24" fill="none" stroke="url(#ring)" stroke-width="4" opacity="0.7" />
    <circle cx="820" cy="40" r="140" fill="#5865f2" opacity="0.12" />
    <circle cx="720" cy="300" r="120" fill="#e11d48" opacity="0.10" />
    <circle cx="146" cy="160" r="96" fill="none" stroke="url(#ring)" stroke-width="7" />
    ${avatarEl}
    <text x="280" y="108" font-family="sans-serif" font-size="22" font-weight="700" letter-spacing="4" fill="#38bdf8">WELCOME TO ${safeServer.toUpperCase()}</text>
    <text x="280" y="176" font-family="sans-serif" font-size="54" font-weight="800" fill="#f8fafc">${safeName}</text>
    <rect x="280" y="206" width="210" height="44" rx="22" fill="#5865f2" fill-opacity="0.24" stroke="#5865f2" stroke-width="2" />
    <text x="385" y="235" text-anchor="middle" font-family="sans-serif" font-size="20" font-weight="700" fill="#e0e7ff">MEMBER #${Number(memberCount) || 1}</text>
    <text x="515" y="235" font-family="sans-serif" font-size="18" font-weight="600" fill="#94a3b8">Pick roles in #pick-roles</text>
  </svg>`;

  return renderSvgToPng(svg);
}

async function renderRankCard({ username, level, rankText, currentXP, intoLevel, needed, messages, voiceHours, badges = [], avatarUrl }) {
  const avatar = await fetchAvatarDataUri(avatarUrl);
  const safeName = escXml(String(username || 'Player').slice(0, 20));
  const safeRank = escXml(String(rankText || 'Unranked'));
  const pct = needed > 0 ? Math.min(1, Math.max(0, intoLevel / needed)) : 0;
  const barW = Math.round(540 * pct);

  const avatarEl = avatar
    ? `<image href="${avatar}" x="48" y="55" width="150" height="150" clip-path="url(#rAv)" preserveAspectRatio="xMidYMid slice" />`
    : `<circle cx="123" cy="130" r="75" fill="#1e293b" /><text x="123" y="145" text-anchor="middle" font-family="sans-serif" font-size="52" font-weight="700" fill="#e2e8f0">${safeName.charAt(0).toUpperCase()}</text>`;

  const badgeText = badges.length
    ? escXml(badges.slice(0, 4).join('  •  ').replace(/[^\x20-\x7E•]/g, '').trim())
    : 'Chat &amp; hang out in VC to unlock badges!';

  const svg = `
  <svg width="860" height="270" viewBox="0 0 860 270" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="rbg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#0b0e17" />
        <stop offset="60%" stop-color="#13192b" />
        <stop offset="100%" stop-color="#1a1432" />
      </linearGradient>
      <linearGradient id="bar" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#38bdf8" />
        <stop offset="50%" stop-color="#5865f2" />
        <stop offset="100%" stop-color="#a855f7" />
      </linearGradient>
      <clipPath id="rAv"><circle cx="123" cy="130" r="75" /></clipPath>
    </defs>
    <rect width="860" height="270" rx="22" fill="url(#rbg)" />
    <rect x="2" y="2" width="856" height="266" rx="20" fill="none" stroke="#334155" stroke-width="3" />
    <circle cx="123" cy="130" r="80" fill="none" stroke="url(#bar)" stroke-width="6" />
    ${avatarEl}

    <text x="236" y="88" font-family="sans-serif" font-size="38" font-weight="800" fill="#f8fafc">${safeName}</text>

    <rect x="615" y="48" width="95" height="38" rx="19" fill="#5865f2" fill-opacity="0.22" stroke="#5865f2" stroke-width="2" />
    <text x="662" y="73" text-anchor="middle" font-family="sans-serif" font-size="18" font-weight="700" fill="#c7d2fe">${safeRank}</text>

    <rect x="722" y="48" width="102" height="38" rx="19" fill="#22c55e" fill-opacity="0.18" stroke="#22c55e" stroke-width="2" />
    <text x="773" y="73" text-anchor="middle" font-family="sans-serif" font-size="18" font-weight="700" fill="#86efac">LVL ${Number(level) || 0}</text>

    <text x="236" y="132" font-family="sans-serif" font-size="17" font-weight="600" fill="#94a3b8">${Number(currentXP || 0).toLocaleString()} Total XP   •   ${Number(messages || 0)} msgs   •   ${escXml(voiceHours)}h VC</text>

    <rect x="236" y="154" width="540" height="24" rx="12" fill="#1e293b" />
    <rect x="236" y="154" width="${Math.max(barW, pct > 0 ? 18 : 0)}" height="24" rx="12" fill="url(#bar)" />
    <text x="790" y="172" font-family="sans-serif" font-size="16" font-weight="700" fill="#e2e8f0">${Math.round(pct * 100)}%</text>
    <text x="236" y="200" font-family="sans-serif" font-size="15" font-weight="600" fill="#cbd5e1">${Number(intoLevel || 0)} / ${Number(needed || 100)} XP to Level ${(Number(level) || 0) + 1}</text>

    <text x="236" y="232" font-family="sans-serif" font-size="14" font-weight="600" fill="#94a3b8">${badgeText}</text>
  </svg>`;

  return renderSvgToPng(svg);
}

module.exports = {
  renderWelcomeCard,
  renderRankCard
};
