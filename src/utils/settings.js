const db = require('../db');

const cache = new Map();

const DEFAULT_SETTINGS = (guildId) => ({
  guild_id: guildId,
  welcome_channel_id: null,
  mod_log_channel_id: null,
  clips_channel_id: null,
  suggestions_channel_id: null,
  auto_role_id: null,
  member_counter_channel_id: null,
  member_counter_updated_at: 0,
  level_up_channel_id: null,
  level_roles_enabled: true,
  genshin_region: 'asia',
  updated_at: 0
});

const ALLOWED_COLUMNS = new Set([
  'welcome_channel_id',
  'mod_log_channel_id',
  'clips_channel_id',
  'suggestions_channel_id',
  'auto_role_id',
  'member_counter_channel_id',
  'member_counter_updated_at',
  'level_up_channel_id',
  'level_roles_enabled',
  'genshin_region'
]);

async function getSettings(guildId) {
  if (cache.has(guildId)) return cache.get(guildId);

  let settings = DEFAULT_SETTINGS(guildId);
  if (db.isDBReady()) {
    try {
      const res = await db.query('SELECT * FROM guild_settings WHERE guild_id = $1', [guildId]);
      if (res.rows[0]) {
        settings = { ...settings, ...res.rows[0] };
      }
    } catch (err) {
      console.error('[SETTINGS ERROR] Failed to load guild settings:', err.message);
    }
  }
  cache.set(guildId, settings);
  return settings;
}

async function updateSetting(guildId, column, value) {
  if (!ALLOWED_COLUMNS.has(column)) {
    throw new Error(`Invalid setting column: ${column}`);
  }
  const current = await getSettings(guildId);
  const updated = { ...current, [column]: value, updated_at: Date.now() };
  cache.set(guildId, updated);

  if (db.isDBReady()) {
    try {
      await db.query(
        `INSERT INTO guild_settings (guild_id, ${column}, updated_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (guild_id)
         DO UPDATE SET ${column} = EXCLUDED.${column}, updated_at = EXCLUDED.updated_at`,
        [guildId, value, updated.updated_at]
      );
    } catch (err) {
      console.error(`[SETTINGS ERROR] Failed to save ${column}:`, err.message);
    }
  }
  return updated;
}

function findTextChannelByNames(guild, names) {
  for (const name of names) {
    const ch = guild.channels.cache.find(
      c => c.isTextBased() && !c.isVoiceBased() && !c.isThread() && c.name.toLowerCase().includes(name)
    );
    if (ch) return ch;
  }
  return null;
}

async function resolveChannel(guild, settingKey, fallbackNames = []) {
  const settings = await getSettings(guild.id);
  const configuredId = settings[settingKey];
  if (configuredId) {
    const ch = guild.channels.cache.get(configuredId) || await guild.channels.fetch(configuredId).catch(() => null);
    if (ch) return ch;
  }
  if (fallbackNames.length > 0) {
    return findTextChannelByNames(guild, fallbackNames);
  }
  return null;
}

module.exports = {
  getSettings,
  updateSetting,
  resolveChannel,
  findTextChannelByNames
};
