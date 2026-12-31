const { Resvg } = require('@resvg/resvg-js');

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function renderSvg(svg) {
  return new Resvg(svg, { fitTo: { mode: 'original' }, font: { loadSystemFonts: true } }).render().asPng();
}

function wrapText(text, maxChars = 22, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length <= maxChars) {
      cur = (cur + ' ' + w).trim();
    } else {
      if (cur) lines.push(cur);
      cur = w.slice(0, maxChars);
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

const TIER_COLORS = {
  S: '#ff2a6d',
  A: '#ff5e00',
  B: '#fcee0a',
  C: '#05ffa1',
  D: '#00f0ff'
};

async function renderTierListPng({ topic, tiers }) {
  const rowH = 82;
  const topY = 88;
  const order = ['S', 'A', 'B', 'C', 'D'];
  const h = topY + order.length * rowH + 34;

  const rowsSvg = order.map((tier, ri) => {
    const y = topY + ri * rowH;
    const col = TIER_COLORS[tier];
    const items = (tiers[tier] || []).slice(0, 6);
    const pills = items.map((name, idx) => {
      const px = 128 + idx * 124;
      return `
        <rect x="${px}" y="${y + 16}" width="116" height="46" rx="6" fill="#131930" stroke="${col}" stroke-width="1.6" />
        <text x="${px + 58}" y="${y + 44}" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#f8fafc">${escXml(name.slice(0, 12))}</text>`;
    }).join('');
    return `
      <rect x="28" y="${y + 4}" width="844" height="${rowH - 8}" rx="8" fill="#0b1022" stroke="#1e293b" stroke-width="1.5" />
      <rect x="28" y="${y + 4}" width="86" height="${rowH - 8}" rx="8" fill="${col}" />
      <text x="71" y="${y + 52}" text-anchor="middle" font-family="sans-serif" font-size="34" font-weight="800" fill="#050712">${tier}</text>
      ${pills || `<text x="140" y="${y + 46}" font-family="sans-serif" font-size="14" font-weight="600" fill="#475569">—</text>`}`;
  }).join('');

  const svg = `
  <svg width="900" height="${h}" viewBox="0 0 900 ${h}" xmlns="http://www.w3.org/2000/svg">
    <rect width="900" height="${h}" fill="#050712" />
    <rect x="4" y="4" width="892" height="${h - 8}" rx="18" fill="#070a18" stroke="#00f0ff" stroke-width="2.5" />
    <text x="34" y="48" font-family="sans-serif" font-size="28" font-weight="800" letter-spacing="2" fill="#fcee0a">TIER LIST // ${escXml(String(topic || 'SERVER').toUpperCase().slice(0, 30))}</text>
    <text x="866" y="46" text-anchor="end" font-family="sans-serif" font-size="13" font-weight="700" letter-spacing="3" fill="#00f0ff">THE DUDES</text>
    ${rowsSvg}
  </svg>`;
  return renderSvg(svg);
}

async function renderBingoCardPng({ title, cells, marked = [] }) {
  const cellW = 148;
  const cellH = 104;
  const startX = 30;
  const startY = 98;
  const markedSet = new Set(marked);

  const gridSvg = cells.slice(0, 25).map((label, i) => {
    const r = Math.floor(i / 5);
    const c = i % 5;
    const x = startX + c * (cellW + 8);
    const y = startY + r * (cellH + 8);
    const isFree = i === 12;
    const isHit = isFree || markedSet.has(i);
    const bg = isHit ? '#0f2e2b' : '#0d1328';
    const stroke = isFree ? '#fcee0a' : isHit ? '#05ffa1' : '#334155';
    const lines = wrapText(isFree ? 'FREE SPACE' : label, 15, 3);
    const textEls = lines.map((ln, li) =>
      `<text x="${x + cellW / 2}" y="${y + (cellH / 2) - ((lines.length - 1) * 9) + li * 19 + 5}" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="${isHit ? '#05ffa1' : '#e2e8f0'}">${escXml(ln)}</text>`
    ).join('');
    return `
      <rect x="${x}" y="${y}" width="${cellW}" height="${cellH}" rx="10" fill="${bg}" stroke="${stroke}" stroke-width="${isHit ? 2.8 : 1.5}" />
      ${isHit && !isFree ? `<text x="${x + cellW - 14}" y="${y + 20}" text-anchor="end" font-family="sans-serif" font-size="13" font-weight="800" fill="#05ffa1">X</text>` : ''}
      ${textEls}`;
  }).join('');

  const svg = `
  <svg width="832" height="680" viewBox="0 0 832 680" xmlns="http://www.w3.org/2000/svg">
    <rect width="832" height="680" fill="#050712" />
    <rect x="4" y="4" width="824" height="672" rx="20" fill="#070a18" stroke="#ff0090" stroke-width="3" />
    <text x="34" y="54" font-family="sans-serif" font-size="30" font-weight="800" letter-spacing="2" fill="#fcee0a">// BINGO: ${escXml(String(title || 'GAME NIGHT').toUpperCase().slice(0, 22))}</text>
    <text x="798" y="52" text-anchor="end" font-family="sans-serif" font-size="14" font-weight="700" letter-spacing="2" fill="#00f0ff">THE DUDES</text>
    <text x="34" y="78" font-family="sans-serif" font-size="14" font-weight="600" fill="#94a3b8">Use the dropdown below to stamp squares! 5 in a row = +200 coins</text>
    ${gridSvg}
  </svg>`;
  return renderSvg(svg);
}

const MEME_TEMPLATES = {
  nightcity: { label: 'Night City Neon', c1: '#ff0090', c2: '#00f0ff', bg1: '#050712', bg2: '#1d062d' },
  solar: { label: 'Cyber Yellow Alert', c1: '#fcee0a', c2: '#ff5e00', bg1: '#141004', bg2: '#2c1504' },
  matrix: { label: 'Netrunner Acid', c1: '#05ffa1', c2: '#00f0ff', bg1: '#041410', bg2: '#06202a' },
  clown: { label: 'Skill Issue Crimson', c1: '#ff2a6d', c2: '#b026ff', bg1: '#1a060e', bg2: '#180828' }
};

async function renderMemePng({ template = 'nightcity', top = '', bottom = '', author = 'THE DUDEs' }) {
  const t = MEME_TEMPLATES[template] || MEME_TEMPLATES.nightcity;
  const topLines = wrapText(String(top || '').toUpperCase(), 24, 3);
  const botLines = wrapText(String(bottom || '').toUpperCase(), 24, 3);

  const topSvg = topLines.map((ln, i) =>
    `<text x="420" y="${88 + i * 52}" text-anchor="middle" font-family="sans-serif" font-size="44" font-weight="900" fill="#f8fafc" stroke="#000000" stroke-width="2.5">${escXml(ln)}</text>`
  ).join('');
  const botSvg = botLines.map((ln, i) =>
    `<text x="420" y="${390 + (i - (botLines.length - 1)) * 52}" text-anchor="middle" font-family="sans-serif" font-size="44" font-weight="900" fill="${t.c1}" stroke="#000000" stroke-width="2.5">${escXml(ln)}</text>`
  ).join('');

  const svg = `
  <svg width="840" height="460" viewBox="0 0 840 460" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="mbg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${t.bg1}" />
        <stop offset="100%" stop-color="${t.bg2}" />
      </linearGradient>
      <linearGradient id="mbrd" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${t.c1}" />
        <stop offset="100%" stop-color="${t.c2}" />
      </linearGradient>
    </defs>
    <rect width="840" height="460" rx="18" fill="url(#mbg)" />
    <rect x="6" y="6" width="828" height="448" rx="16" fill="none" stroke="url(#mbrd)" stroke-width="5" />
    <circle cx="720" cy="80" r="160" fill="${t.c1}" opacity="0.14" />
    <circle cx="120" cy="380" r="160" fill="${t.c2}" opacity="0.14" />
    <line x1="60" y1="230" x2="780" y2="230" stroke="url(#mbrd)" stroke-width="2" stroke-dasharray="10 8" opacity="0.55" />
    ${topSvg}
    ${botSvg}
    <text x="810" y="438" text-anchor="end" font-family="sans-serif" font-size="13" font-weight="700" letter-spacing="2" fill="#94a3b8">${escXml(author.toUpperCase().slice(0, 22))} // THE DUDES</text>
  </svg>`;
  return renderSvg(svg);
}

module.exports = {
  MEME_TEMPLATES,
  renderTierListPng,
  renderBingoCardPng,
  renderMemePng
};
