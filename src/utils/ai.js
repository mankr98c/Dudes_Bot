const config = require('../config');

const COOLDOWN_MS = 15 * 1000;
let cooldownUntil = 0;

function isAIEnabled() {
  return Boolean(config.geminiApiKey && config.geminiApiKey.trim().length > 0);
}

function missingKeyMessage() {
  return '🤖 AI features need **`GEMINI_API_KEY`** added in Railway → **`Dudes_Bot`** → **Variables**. (Get a free key at Google AI Studio!)';
}

function truncateForDiscord(text, max = 1900) {
  const s = String(text || '').trim();
  if (s.length <= max) return s;
  return s.slice(0, max - 15).trimEnd() + '\n…_(truncated)_';
}

async function callGeminiOnce({ model, systemInstruction, parts, maxTokens, temperature, jsonMode, timeoutMs }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      maxOutputTokens: maxTokens,
      temperature
    }
  };
  if (systemInstruction) {
    body.systemInstruction = { parts: [{ text: systemInstruction }] };
  }
  if (jsonMode) {
    body.generationConfig.responseMimeType = 'application/json';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const err = new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 180)}`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const out = data?.candidates?.[0]?.content?.parts
      ?.map(p => p.text || '')
      .join('')
      .trim();
    if (!out) throw new Error('Gemini returned empty response');
    return out;
  } finally {
    clearTimeout(timer);
  }
}

async function generateText({
  prompt,
  systemInstruction = 'You are THE DUDE\'S Bot — a friendly, concise gaming & anime assistant for THE DUDES Discord server (Valorant, Apex Legends, Genshin Impact, Fortnite, Mobile Games, Anime, Movies). Keep replies crisp, accurate, and formatted cleanly for Discord.',
  model = config.geminiModel,
  maxTokens = 700,
  temperature = 0.7,
  image = null, // { base64, mimeType }
  jsonMode = false,
  timeoutMs = 20000
}) {
  if (!isAIEnabled()) {
    throw new Error('GEMINI_API_KEY is not configured');
  }
  if (Date.now() < cooldownUntil) {
    throw new Error('AI is cooling down briefly after a rate limit — try again in a few seconds.');
  }

  const parts = [{ text: prompt }];
  if (image?.base64 && image?.mimeType) {
    parts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.base64
      }
    });
  }

  const modelsToTry = [model];
  if (config.geminiFastModel && config.geminiFastModel !== model) {
    modelsToTry.push(config.geminiFastModel);
  }

  let lastErr = null;
  for (const candidate of modelsToTry) {
    try {
      return await callGeminiOnce({
        model: candidate,
        systemInstruction,
        parts,
        maxTokens,
        temperature,
        jsonMode,
        timeoutMs
      });
    } catch (err) {
      lastErr = err;
      if (err.status === 429 || err.status === 503) {
        cooldownUntil = Date.now() + COOLDOWN_MS;
      }
      console.warn(`[AI WARN] Model ${candidate} failed:`, err.message);
    }
  }
  throw lastErr || new Error('All Gemini models failed');
}

async function generateJSON(opts) {
  const raw = await generateText({ ...opts, jsonMode: true });
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(cleaned);
}

async function downloadAttachmentAsInlineImage(attachment, maxBytes = 6 * 1024 * 1024) {
  if (!attachment) return null;
  const mime = attachment.contentType || '';
  if (!mime.startsWith('image/')) {
    throw new Error('Please attach an image file (PNG, JPG, WebP).');
  }
  if (attachment.size && attachment.size > maxBytes) {
    throw new Error('Image is too large (max 6 MB).');
  }
  const res = await fetch(attachment.url);
  if (!res.ok) throw new Error('Could not download attached image.');
  const buf = Buffer.from(await res.arrayBuffer());
  return { base64: buf.toString('base64'), mimeType: mime };
}

module.exports = {
  isAIEnabled,
  missingKeyMessage,
  truncateForDiscord,
  generateText,
  generateJSON,
  downloadAttachmentAsInlineImage
};
