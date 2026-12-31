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
    <text x="515" y="235" font-family="sans-serif" font-size="18" font-weight="600" fill="#94a3b8">Agree in #rules  •  Pick roles</text>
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

async function renderLevelUpCard({ username, level, unlockedRoles = [], avatarUrl }) {
  const avatar = await fetchAvatarDataUri(avatarUrl);
  const safeName = escXml(String(username || 'Player').slice(0, 22));
  const safeRoles = unlockedRoles.length
    ? escXml(`Unlocked: ${unlockedRoles.join(', ').slice(0, 48)}`)
    : 'Keep chatting &amp; squadding up for rewards!';

  const avatarEl = avatar
    ? `<image href="${avatar}" x="46" y="45" width="130" height="130" clip-path="url(#lvAv)" preserveAspectRatio="xMidYMid slice" />`
    : `<circle cx="111" cy="110" r="65" fill="#1e293b" /><text x="111" y="124" text-anchor="middle" font-family="sans-serif" font-size="44" font-weight="700" fill="#e2e8f0">${safeName.charAt(0).toUpperCase()}</text>`;

  const svg = `
  <svg width="820" height="220" viewBox="0 0 820 220" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="lvbg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#0b1020" />
        <stop offset="60%" stop-color="#151e38" />
        <stop offset="100%" stop-color="#2a1545" />
      </linearGradient>
      <linearGradient id="lvring" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#22c55e" />
        <stop offset="50%" stop-color="#38bdf8" />
        <stop offset="100%" stop-color="#a855f7" />
      </linearGradient>
      <clipPath id="lvAv"><circle cx="111" cy="110" r="65" /></clipPath>
    </defs>
    <rect width="820" height="220" rx="22" fill="url(#lvbg)" />
    <rect x="2" y="2" width="816" height="216" rx="20" fill="none" stroke="url(#lvring)" stroke-width="4" opacity="0.8" />
    <circle cx="111" cy="110" r="70" fill="none" stroke="url(#lvring)" stroke-width="6" />
    ${avatarEl}
    <text x="208" y="76" font-family="sans-serif" font-size="18" font-weight="700" letter-spacing="3" fill="#4ade80">LEVEL UP</text>
    <text x="208" y="128" font-family="sans-serif" font-size="44" font-weight="800" fill="#f8fafc">${safeName}</text>
    <text x="208" y="168" font-family="sans-serif" font-size="17" font-weight="600" fill="#cbd5e1">${safeRoles}</text>
    <rect x="640" y="54" width="144" height="112" rx="20" fill="#22c55e" fill-opacity="0.16" stroke="#22c55e" stroke-width="3" />
    <text x="712" y="96" text-anchor="middle" font-family="sans-serif" font-size="18" font-weight="700" letter-spacing="2" fill="#86efac">LEVEL</text>
    <text x="712" y="148" text-anchor="middle" font-family="sans-serif" font-size="52" font-weight="800" fill="#f8fafc">${Number(level) || 1}</text>
  </svg>`;

  return renderSvgToPng(svg);
}

async function renderMvpCard({ title = 'WEEKLY MVP', subtitle = 'THE DUDEs', username, statLabel = 'SCORE', statValue = '0', avatarUrl }) {
  const avatar = await fetchAvatarDataUri(avatarUrl);
  const safeTitle = escXml(String(title || 'WEEKLY MVP').slice(0, 26).toUpperCase());
  const safeSub = escXml(String(subtitle || 'THE DUDEs').slice(0, 32));
  const safeName = escXml(String(username || 'Champion').slice(0, 20));
  const safeLabel = escXml(String(statLabel || 'SCORE').slice(0, 14).toUpperCase());
  const safeVal = escXml(String(statValue ?? '0').slice(0, 14));

  const avatarEl = avatar
    ? `<image href="${avatar}" x="52" y="56" width="158" height="158" clip-path="url(#mvpAv)" preserveAspectRatio="xMidYMid slice" />`
    : `<circle cx="131" cy="135" r="79" fill="#1e293b" /><text x="131" y="152" text-anchor="middle" font-family="sans-serif" font-size="54" font-weight="700" fill="#fef08a">${safeName.charAt(0).toUpperCase()}</text>`;

  const svg = `
  <svg width="860" height="270" viewBox="0 0 860 270" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="mvpbg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#140d1d" />
        <stop offset="55%" stop-color="#1f172a" />
        <stop offset="100%" stop-color="#2c1d0f" />
      </linearGradient>
      <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fde047" />
        <stop offset="50%" stop-color="#f59e0b" />
        <stop offset="100%" stop-color="#ea580c" />
      </linearGradient>
      <clipPath id="mvpAv"><circle cx="131" cy="135" r="79" /></clipPath>
    </defs>
    <rect width="860" height="270" rx="24" fill="url(#mvpbg)" />
    <rect x="3" y="3" width="854" height="264" rx="22" fill="none" stroke="url(#gold)" stroke-width="4" opacity="0.85" />
    <circle cx="790" cy="40" r="130" fill="#f59e0b" opacity="0.12" />
    <circle cx="131" cy="135" r="85" fill="none" stroke="url(#gold)" stroke-width="7" />
    ${avatarEl}
    <text x="252" y="88" font-family="sans-serif" font-size="20" font-weight="800" letter-spacing="4" fill="#fbbf24">${safeTitle}</text>
    <text x="252" y="148" font-family="sans-serif" font-size="50" font-weight="800" fill="#f8fafc">${safeName}</text>
    <text x="252" y="192" font-family="sans-serif" font-size="18" font-weight="600" fill="#cbd5e1">${safeSub}</text>
    <rect x="650" y="72" width="174" height="126" rx="22" fill="#f59e0b" fill-opacity="0.16" stroke="#fbbf24" stroke-width="3" />
    <text x="737" y="114" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700" letter-spacing="2" fill="#fde68a">${safeLabel}</text>
    <text x="737" y="166" text-anchor="middle" font-family="sans-serif" font-size="40" font-weight="800" fill="#fef9c3">${safeVal}</text>
  </svg>`;

  return renderSvgToPng(svg);
}

async function renderHeaderBanner({ title, subtitle = '', accentFrom = '#5865f2', accentTo = '#38bdf8' }) {
  const safeTitle = escXml(String(title || 'THE DUDES').toUpperCase().slice(0, 28));
  const safeSub = escXml(String(subtitle || '').slice(0, 72));
  const svg = `
  <svg width="960" height="200" viewBox="0 0 960 200" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="hbg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#090d1a" />
        <stop offset="55%" stop-color="#12182e" />
        <stop offset="100%" stop-color="#1a1230" />
      </linearGradient>
      <linearGradient id="hacc" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${escXml(accentFrom)}" />
        <stop offset="100%" stop-color="${escXml(accentTo)}" />
      </linearGradient>
    </defs>
    <rect width="960" height="200" rx="22" fill="url(#hbg)" />
    <rect x="2" y="2" width="956" height="196" rx="20" fill="none" stroke="url(#hacc)" stroke-width="4" opacity="0.8" />
    <circle cx="880" cy="30" r="120" fill="${escXml(accentFrom)}" opacity="0.16" />
    <circle cx="110" cy="180" r="100" fill="${escXml(accentTo)}" opacity="0.12" />
    <rect x="44" y="56" width="8" height="88" rx="4" fill="url(#hacc)" />
    <text x="72" y="102" font-family="sans-serif" font-size="48" font-weight="800" letter-spacing="3" fill="#f8fafc">${safeTitle}</text>
    <text x="72" y="140" font-family="sans-serif" font-size="21" font-weight="600" fill="#cbd5e1">${safeSub}</text>
    <text x="916" y="172" text-anchor="end" font-family="sans-serif" font-size="14" font-weight="700" letter-spacing="3" fill="#64748b">THE DUDES</text>
  </svg>`;
  return renderSvgToPng(svg);
}

module.exports = {
  renderWelcomeCard,
  renderRankCard,
  renderLevelUpCard,
  renderMvpCard,
  renderHeaderBanner
};
