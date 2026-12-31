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

function cyberDefs(id, accentFrom = '#00f0ff', accentTo = '#ff0090') {
  return `
    <linearGradient id="${id}bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#050712" />
      <stop offset="52%" stop-color="#0c0820" />
      <stop offset="100%" stop-color="#1a0628" />
    </linearGradient>
    <linearGradient id="${id}acc" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${escXml(accentFrom)}" />
      <stop offset="100%" stop-color="${escXml(accentTo)}" />
    </linearGradient>
    <pattern id="${id}grid" width="28" height="28" patternUnits="userSpaceOnUse">
      <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#00f0ff" stroke-width="0.6" opacity="0.09" />
    </pattern>
    <pattern id="${id}scan" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="1" fill="#ffffff" opacity="0.03" />
    </pattern>`;
}

function cyberFrame(w, h, id, accentFrom = '#00f0ff', accentTo = '#ff0090') {
  const c = 26;
  const pts = `${c},2 ${w - 2},2 ${w - 2},${h - c} ${w - c},${h - 2} 2,${h - 2} 2,${c}`;
  return `
    <polygon points="${pts}" fill="url(#${id}bg)" />
    <polygon points="${pts}" fill="url(#${id}grid)" />
    <polygon points="${pts}" fill="url(#${id}scan)" />
    <polygon points="${pts}" fill="none" stroke="url(#${id}acc)" stroke-width="3.5" opacity="0.92" />
    <line x1="2" y1="${c + 10}" x2="${c + 10}" y2="2" stroke="${escXml(accentFrom)}" stroke-width="2" opacity="0.65" />
    <line x1="${w - c - 10}" y1="${h - 2}" x2="${w - 2}" y2="${h - c - 10}" stroke="${escXml(accentTo)}" stroke-width="2" opacity="0.65" />
    <rect x="26" y="0" width="90" height="4" fill="#fcee0a" opacity="0.9" />
    <rect x="${w - 116}" y="${h - 4}" width="90" height="4" fill="${escXml(accentTo)}" opacity="0.9" />`;
}

async function renderWelcomeCard({ username, memberCount, avatarUrl, serverName = 'THE DUDEs' }) {
  const avatar = await fetchAvatarDataUri(avatarUrl);
  const safeName = escXml(String(username || 'Player').slice(0, 22));
  const safeServer = escXml(String(serverName || 'THE DUDEs').slice(0, 24));

  const avatarEl = avatar
    ? `<image href="${avatar}" x="56" y="70" width="180" height="180" clip-path="url(#wAv)" preserveAspectRatio="xMidYMid slice" />`
    : `<circle cx="146" cy="160" r="90" fill="#111827" /><text x="146" y="178" text-anchor="middle" font-family="sans-serif" font-size="64" font-weight="800" fill="#00f0ff">${safeName.charAt(0).toUpperCase()}</text>`;

  const svg = `
  <svg width="900" height="320" viewBox="0 0 900 320" xmlns="http://www.w3.org/2000/svg">
    <defs>
      ${cyberDefs('w', '#fcee0a', '#00f0ff')}
      <clipPath id="wAv"><circle cx="146" cy="160" r="90" /></clipPath>
    </defs>
    ${cyberFrame(900, 320, 'w', '#fcee0a', '#00f0ff')}
    <circle cx="810" cy="40" r="145" fill="#ff0090" opacity="0.16" />
    <circle cx="710" cy="300" r="130" fill="#00f0ff" opacity="0.13" />
    <circle cx="146" cy="160" r="98" fill="none" stroke="url(#wacc)" stroke-width="6" />
    ${avatarEl}
    <text x="280" y="102" font-family="sans-serif" font-size="18" font-weight="800" letter-spacing="4" fill="#fcee0a">// CONNECTION ESTABLISHED • ${safeServer.toUpperCase()}</text>
    <text x="280" y="174" font-family="sans-serif" font-size="54" font-weight="800" fill="#f8fafc">${safeName}</text>
    <rect x="280" y="206" width="218" height="44" rx="4" fill="#00f0ff" fill-opacity="0.14" stroke="#00f0ff" stroke-width="2" />
    <text x="389" y="235" text-anchor="middle" font-family="sans-serif" font-size="19" font-weight="800" letter-spacing="2" fill="#00f0ff">RUNNER #${Number(memberCount) || 1}</text>
    <text x="520" y="235" font-family="sans-serif" font-size="18" font-weight="700" fill="#ff2a6d">AGREE IN #RULES  //  EQUIP ROLES</text>
    <text x="866" y="294" text-anchor="end" font-family="sans-serif" font-size="12" font-weight="700" letter-spacing="3" fill="#64748b">SYS.2077 // NIGHT_CITY</text>
  </svg>`;

  return renderSvgToPng(svg);
}

async function renderRankCard({ username, customTitle = null, level, rankText, currentXP, intoLevel, needed, messages, voiceHours, badges = [], avatarUrl }) {
  const avatar = await fetchAvatarDataUri(avatarUrl);
  const safeName = escXml(String(username || 'Player').slice(0, 20));
  const safeTitle = customTitle ? escXml(String(customTitle).slice(0, 28).toUpperCase()) : '';
  const safeRank = escXml(String(rankText || 'Unranked'));
  const pct = needed > 0 ? Math.min(1, Math.max(0, intoLevel / needed)) : 0;
  const barW = Math.round(540 * pct);

  const avatarEl = avatar
    ? `<image href="${avatar}" x="48" y="55" width="150" height="150" clip-path="url(#rAv)" preserveAspectRatio="xMidYMid slice" />`
    : `<circle cx="123" cy="130" r="75" fill="#111827" /><text x="123" y="145" text-anchor="middle" font-family="sans-serif" font-size="52" font-weight="800" fill="#00f0ff">${safeName.charAt(0).toUpperCase()}</text>`;

  const badgeText = badges.length
    ? escXml(badges.slice(0, 4).join('  //  ').replace(/[^\x20-\x7E/]/g, '').trim())
    : 'JACK IN &amp; GRIND TO UNLOCK CYBER BADGES';

  const svg = `
  <svg width="860" height="270" viewBox="0 0 860 270" xmlns="http://www.w3.org/2000/svg">
    <defs>
      ${cyberDefs('r', '#00f0ff', '#ff0090')}
      <clipPath id="rAv"><circle cx="123" cy="130" r="75" /></clipPath>
    </defs>
    ${cyberFrame(860, 270, 'r', '#00f0ff', '#ff0090')}
    <circle cx="800" cy="40" r="130" fill="#b026ff" opacity="0.16" />
    <circle cx="123" cy="130" r="82" fill="none" stroke="url(#racc)" stroke-width="5.5" />
    ${avatarEl}

    <text x="236" y="${safeTitle ? '76' : '88'}" font-family="sans-serif" font-size="38" font-weight="800" fill="#f8fafc">${safeName}</text>
    ${safeTitle ? `<text x="236" y="100" font-family="sans-serif" font-size="13" font-weight="800" letter-spacing="2" fill="#fcee0a">// ${safeTitle}</text>` : ''}

    <rect x="608" y="48" width="98" height="38" rx="4" fill="#ff0090" fill-opacity="0.18" stroke="#ff0090" stroke-width="2" />
    <text x="657" y="73" text-anchor="middle" font-family="sans-serif" font-size="18" font-weight="800" fill="#ff7cc7">${safeRank}</text>

    <rect x="718" y="48" width="106" height="38" rx="4" fill="#fcee0a" fill-opacity="0.16" stroke="#fcee0a" stroke-width="2" />
    <text x="771" y="73" text-anchor="middle" font-family="sans-serif" font-size="18" font-weight="800" fill="#fcee0a">LVL ${Number(level) || 0}</text>

    <text x="236" y="130" font-family="sans-serif" font-size="16" font-weight="700" letter-spacing="1" fill="#00f0ff">${Number(currentXP || 0).toLocaleString()} XP  //  ${Number(messages || 0)} MSGS  //  ${escXml(voiceHours)}H COMMS</text>

    <rect x="236" y="152" width="540" height="22" rx="3" fill="#0f172a" stroke="#334155" stroke-width="1.5" />
    <rect x="236" y="152" width="${Math.max(barW, pct > 0 ? 18 : 0)}" height="22" rx="3" fill="url(#racc)" />
    <text x="790" y="170" font-family="sans-serif" font-size="16" font-weight="800" fill="#fcee0a">${Math.round(pct * 100)}%</text>
    <text x="236" y="198" font-family="sans-serif" font-size="14" font-weight="700" fill="#cbd5e1">${Number(intoLevel || 0)} / ${Number(needed || 100)} XP TO LEVEL ${(Number(level) || 0) + 1}</text>

    <text x="236" y="232" font-family="sans-serif" font-size="13" font-weight="700" letter-spacing="1" fill="#94a3b8">${badgeText}</text>
  </svg>`;

  return renderSvgToPng(svg);
}

async function renderLevelUpCard({ username, level, unlockedRoles = [], avatarUrl }) {
  const avatar = await fetchAvatarDataUri(avatarUrl);
  const safeName = escXml(String(username || 'Player').slice(0, 22));
  const safeRoles = unlockedRoles.length
    ? escXml(`UNLOCKED // ${unlockedRoles.join(', ').slice(0, 44).toUpperCase()}`)
    : 'NEURAL UPGRADE COMPLETE // KEEP GRINDING';

  const avatarEl = avatar
    ? `<image href="${avatar}" x="46" y="45" width="130" height="130" clip-path="url(#lvAv)" preserveAspectRatio="xMidYMid slice" />`
    : `<circle cx="111" cy="110" r="65" fill="#111827" /><text x="111" y="126" text-anchor="middle" font-family="sans-serif" font-size="44" font-weight="800" fill="#05ffa1">${safeName.charAt(0).toUpperCase()}</text>`;

  const svg = `
  <svg width="820" height="220" viewBox="0 0 820 220" xmlns="http://www.w3.org/2000/svg">
    <defs>
      ${cyberDefs('lv', '#05ffa1', '#00f0ff')}
      <clipPath id="lvAv"><circle cx="111" cy="110" r="65" /></clipPath>
    </defs>
    ${cyberFrame(820, 220, 'lv', '#05ffa1', '#00f0ff')}
    <circle cx="111" cy="110" r="71" fill="none" stroke="url(#lvacc)" stroke-width="5.5" />
    ${avatarEl}
    <text x="208" y="76" font-family="sans-serif" font-size="17" font-weight="800" letter-spacing="4" fill="#05ffa1">// LEVEL_UP.EXE</text>
    <text x="208" y="128" font-family="sans-serif" font-size="44" font-weight="800" fill="#f8fafc">${safeName}</text>
    <text x="208" y="166" font-family="sans-serif" font-size="15" font-weight="700" letter-spacing="1" fill="#00f0ff">${safeRoles}</text>
    <rect x="640" y="54" width="144" height="112" rx="6" fill="#05ffa1" fill-opacity="0.12" stroke="#05ffa1" stroke-width="2.5" />
    <text x="712" y="96" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="800" letter-spacing="3" fill="#05ffa1">TIER</text>
    <text x="712" y="148" text-anchor="middle" font-family="sans-serif" font-size="52" font-weight="800" fill="#fcee0a">${Number(level) || 1}</text>
  </svg>`;

  return renderSvgToPng(svg);
}

async function renderMvpCard({ title = 'WEEKLY MVP', subtitle = 'THE DUDEs', username, statLabel = 'SCORE', statValue = '0', avatarUrl }) {
  const avatar = await fetchAvatarDataUri(avatarUrl);
  const safeTitle = escXml(String(title || 'WEEKLY MVP').slice(0, 26).toUpperCase());
  const safeSub = escXml(String(subtitle || 'THE DUDEs').slice(0, 34).toUpperCase());
  const safeName = escXml(String(username || 'Champion').slice(0, 20));
  const safeLabel = escXml(String(statLabel || 'SCORE').slice(0, 14).toUpperCase());
  const safeVal = escXml(String(statValue ?? '0').slice(0, 14));

  const avatarEl = avatar
    ? `<image href="${avatar}" x="52" y="56" width="158" height="158" clip-path="url(#mvpAv)" preserveAspectRatio="xMidYMid slice" />`
    : `<circle cx="131" cy="135" r="79" fill="#111827" /><text x="131" y="152" text-anchor="middle" font-family="sans-serif" font-size="54" font-weight="800" fill="#fcee0a">${safeName.charAt(0).toUpperCase()}</text>`;

  const svg = `
  <svg width="860" height="270" viewBox="0 0 860 270" xmlns="http://www.w3.org/2000/svg">
    <defs>
      ${cyberDefs('m', '#fcee0a', '#ff0090')}
      <clipPath id="mvpAv"><circle cx="131" cy="135" r="79" /></clipPath>
    </defs>
    ${cyberFrame(860, 270, 'm', '#fcee0a', '#ff0090')}
    <circle cx="790" cy="40" r="140" fill="#ff0090" opacity="0.16" />
    <circle cx="131" cy="135" r="86" fill="none" stroke="url(#macc)" stroke-width="6.5" />
    ${avatarEl}
    <text x="252" y="88" font-family="sans-serif" font-size="19" font-weight="800" letter-spacing="4" fill="#fcee0a">// ${safeTitle}</text>
    <text x="252" y="148" font-family="sans-serif" font-size="50" font-weight="800" fill="#f8fafc">${safeName}</text>
    <text x="252" y="190" font-family="sans-serif" font-size="16" font-weight="700" letter-spacing="1.5" fill="#00f0ff">${safeSub}</text>
    <rect x="650" y="72" width="174" height="126" rx="6" fill="#fcee0a" fill-opacity="0.12" stroke="#fcee0a" stroke-width="2.5" />
    <text x="737" y="114" text-anchor="middle" font-family="sans-serif" font-size="15" font-weight="800" letter-spacing="2" fill="#ff7cc7">${safeLabel}</text>
    <text x="737" y="166" text-anchor="middle" font-family="sans-serif" font-size="40" font-weight="800" fill="#fcee0a">${safeVal}</text>
  </svg>`;

  return renderSvgToPng(svg);
}

async function renderHeaderBanner({ title, subtitle = '', accentFrom = '#00f0ff', accentTo = '#ff0090' }) {
  const safeTitle = escXml(String(title || 'THE DUDES').toUpperCase().slice(0, 28));
  const safeSub = escXml(String(subtitle || '').slice(0, 72));
  const svg = `
  <svg width="960" height="200" viewBox="0 0 960 200" xmlns="http://www.w3.org/2000/svg">
    <defs>
      ${cyberDefs('h', accentFrom, accentTo)}
    </defs>
    ${cyberFrame(960, 200, 'h', accentFrom, accentTo)}
    <circle cx="880" cy="30" r="130" fill="${escXml(accentTo)}" opacity="0.2" />
    <circle cx="110" cy="180" r="110" fill="${escXml(accentFrom)}" opacity="0.14" />
    <rect x="44" y="54" width="8" height="92" fill="url(#hacc)" />
    <rect x="58" y="54" width="3" height="92" fill="#fcee0a" opacity="0.8" />
    <text x="78" y="102" font-family="sans-serif" font-size="48" font-weight="800" letter-spacing="4" fill="#f8fafc">${safeTitle}</text>
    <text x="78" y="140" font-family="sans-serif" font-size="20" font-weight="700" fill="#00f0ff">// ${safeSub}</text>
    <text x="918" y="170" text-anchor="end" font-family="sans-serif" font-size="13" font-weight="800" letter-spacing="4" fill="#fcee0a">THE DUDES // 2077</text>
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
