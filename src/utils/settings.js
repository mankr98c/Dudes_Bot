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
  automod_enabled: true,
  ticket_category_id: null,
  ticket_staff_role_id: null,
  daily_checkin_channel_id: null,
  last_daily_checkin_date: null,
  last_clip_winner_week: null,
  news_channel_id: null,
  anime_channel_id: null,
  alerts_channel_id: null,
  starboard_channel_id: null,
  starboard_threshold: 3,
  server_tag: 'DUDE',
  last_wrapped_week: null,
  lfg_board_message_id: null,
  feed_role_pings: true,
  last_wyr_date: null,
  counting_channel_id: null,
  counting_current: 0,
  counting_last_user_id: null,
  counting_high_score: 0,
  in_vc_counter_channel_id: null,
  count_counter_channel_id: null,
  extra_counters_updated_at: 0,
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
  'genshin_region',
  'automod_enabled',
  'ticket_category_id',
  'ticket_staff_role_id',
  'daily_checkin_channel_id',
  'last_daily_checkin_date',
  'last_clip_winner_week',
  'news_channel_id',
  'anime_channel_id',
  'alerts_channel_id',
  'starboard_channel_id',
  'starboard_threshold',
  'server_tag',
  'last_wrapped_week',
  'lfg_board_message_id',
  'feed_role_pings',
  'last_wyr_date',
  'counting_channel_id',
  'counting_current',
  'counting_last_user_id',
  'counting_high_score',
  'in_vc_counter_channel_id',
  'count_counter_channel_id',
  'extra_counters_updated_at'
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
