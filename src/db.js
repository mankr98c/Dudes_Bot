const { Pool } = require('pg');
const config = require('./config');

let pool = null;
let ready = false;

function getSslConfig(url) {
  if (!url) return false;
  if (url.includes('railway.internal') || url.includes('localhost') || url.includes('127.0.0.1')) {
    return false;
  }
  return { rejectUnauthorized: false };
}

async function initDB() {
  if (!config.databaseUrl) {
    console.warn('[DB WARN] DATABASE_URL not set — running in memory-only fallback mode.');
    return false;
  }

  pool = new Pool({
    connectionString: config.databaseUrl,
    ssl: getSslConfig(config.databaseUrl),
    max: 10,
    idleTimeoutMillis: 30000
  });

  pool.on('error', (err) => {
    console.error('[DB POOL ERROR]', err.message);
  });

  try {
    await pool.query('SELECT 1');

    await pool.query(`
      CREATE TABLE IF NOT EXISTS guild_settings (
        guild_id TEXT PRIMARY KEY,
        welcome_channel_id TEXT,
        mod_log_channel_id TEXT,
        clips_channel_id TEXT,
        suggestions_channel_id TEXT,
        auto_role_id TEXT,
        member_counter_channel_id TEXT,
        member_counter_updated_at BIGINT DEFAULT 0,
        level_up_channel_id TEXT,
        level_roles_enabled BOOLEAN DEFAULT TRUE,
        genshin_region TEXT DEFAULT 'asia',
        updated_at BIGINT DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS user_xp (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        xp INTEGER NOT NULL DEFAULT 0,
        level INTEGER NOT NULL DEFAULT 0,
        messages INTEGER NOT NULL DEFAULT 0,
        voice_minutes INTEGER NOT NULL DEFAULT 0,
        last_xp_at BIGINT DEFAULT 0,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS user_profiles (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        riot_id TEXT,
        apex_id TEXT,
        genshin_uid TEXT,
        fortnite_id TEXT,
        bgmi_id TEXT,
        bio TEXT,
        updated_at BIGINT DEFAULT 0,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS lfg_sessions (
        message_id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        guild_id TEXT NOT NULL,
        host_id TEXT NOT NULL,
        game TEXT NOT NULL,
        icon TEXT NOT NULL,
        total_capacity INTEGER NOT NULL,
        members JSONB NOT NULL DEFAULT '[]'::jsonb,
        activity TEXT,
        note TEXT,
        voice_channel_id TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        expires_at BIGINT NOT NULL,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS temp_channels (
        channel_id TEXT PRIMARY KEY,
        guild_id TEXT NOT NULL,
        owner_id TEXT NOT NULL,
        control_message_id TEXT,
        is_locked BOOLEAN DEFAULT FALSE,
        is_hidden BOOLEAN DEFAULT FALSE,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS events (
        message_id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        guild_id TEXT NOT NULL,
        host_id TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        note TEXT,
        starts_at BIGINT NOT NULL,
        going JSONB NOT NULL DEFAULT '[]'::jsonb,
        maybe JSONB NOT NULL DEFAULT '[]'::jsonb,
        cant JSONB NOT NULL DEFAULT '[]'::jsonb,
        reminded BOOLEAN DEFAULT FALSE,
        started BOOLEAN DEFAULT FALSE,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS polls (
        message_id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        guild_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        question TEXT NOT NULL,
        options JSONB NOT NULL,
        votes JSONB NOT NULL DEFAULT '{}'::jsonb,
        ends_at BIGINT,
        closed BOOLEAN DEFAULT FALSE,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS clip_votes (
        message_id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        guild_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'clip',
        upvotes INTEGER NOT NULL DEFAULT 0,
        downvotes INTEGER NOT NULL DEFAULT 0,
        jump_url TEXT,
        created_at BIGINT NOT NULL
      );
    `);

    ready = true;
    console.log('[DB ONLINE] PostgreSQL connected and schema verified.');
    return true;
  } catch (err) {
    console.error('[DB INIT ERROR] Failed to connect/initialize PostgreSQL:', err.message);
    ready = false;
    return false;
  }
}

function isDBReady() {
  return ready && pool !== null;
}

async function query(text, params = []) {
  if (!isDBReady()) return null;
  return pool.query(text, params);
}

module.exports = {
  initDB,
  isDBReady,
  query,
  getPool: () => pool
};
