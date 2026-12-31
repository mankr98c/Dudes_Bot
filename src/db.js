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
        automod_enabled BOOLEAN DEFAULT TRUE,
        ticket_category_id TEXT,
        ticket_staff_role_id TEXT,
        daily_checkin_channel_id TEXT,
        last_daily_checkin_date TEXT,
        last_clip_winner_week TEXT,
        news_channel_id TEXT,
        anime_channel_id TEXT,
        alerts_channel_id TEXT,
        updated_at BIGINT DEFAULT 0
      );

      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS automod_enabled BOOLEAN DEFAULT TRUE;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS ticket_category_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS ticket_staff_role_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS daily_checkin_channel_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS last_daily_checkin_date TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS last_clip_winner_week TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS news_channel_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS anime_channel_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS alerts_channel_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS starboard_channel_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS starboard_threshold INTEGER DEFAULT 3;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS server_tag TEXT DEFAULT 'DUDE';
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS last_wrapped_week TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS lfg_board_message_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS feed_role_pings BOOLEAN DEFAULT TRUE;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS last_wyr_date TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS counting_channel_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS counting_current INTEGER DEFAULT 0;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS counting_last_user_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS counting_high_score INTEGER DEFAULT 0;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS in_vc_counter_channel_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS count_counter_channel_id TEXT;
      ALTER TABLE guild_settings ADD COLUMN IF NOT EXISTS extra_counters_updated_at BIGINT DEFAULT 0;

      ALTER TABLE temp_channels ADD COLUMN IF NOT EXISTS custom_name BOOLEAN DEFAULT FALSE;
      ALTER TABLE temp_channels ADD COLUMN IF NOT EXISTS last_renamed_at BIGINT DEFAULT 0;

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

      CREATE TABLE IF NOT EXISTS economy (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        coins INTEGER NOT NULL DEFAULT 100,
        daily_streak INTEGER NOT NULL DEFAULT 0,
        last_daily_at BIGINT DEFAULT 0,
        custom_role_id TEXT,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS giveaways (
        message_id TEXT PRIMARY KEY,
        channel_id TEXT NOT NULL,
        guild_id TEXT NOT NULL,
        host_id TEXT NOT NULL,
        prize TEXT NOT NULL,
        winners_count INTEGER NOT NULL DEFAULT 1,
        entries JSONB NOT NULL DEFAULT '[]'::jsonb,
        ends_at BIGINT NOT NULL,
        ended BOOLEAN DEFAULT FALSE,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS quotes (
        id SERIAL PRIMARY KEY,
        guild_id TEXT NOT NULL,
        author_id TEXT,
        added_by TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS birthdays (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        month INTEGER NOT NULL,
        day INTEGER NOT NULL,
        last_announced_year INTEGER DEFAULT 0,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS matches (
        id SERIAL PRIMARY KEY,
        guild_id TEXT NOT NULL,
        game TEXT NOT NULL,
        result TEXT NOT NULL,
        score TEXT,
        notes TEXT,
        players JSONB NOT NULL DEFAULT '[]'::jsonb,
        recorded_by TEXT NOT NULL,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tickets (
        channel_id TEXT PRIMARY KEY,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        topic TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        created_at BIGINT NOT NULL,
        closed_at BIGINT
      );

      CREATE TABLE IF NOT EXISTS strikes (
        id SERIAL PRIMARY KEY,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        rule TEXT NOT NULL,
        reason TEXT,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tracked_feeds (
        id SERIAL PRIMARY KEY,
        guild_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        target TEXT NOT NULL,
        label TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        last_item_id TEXT,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS starboard (
        source_message_id TEXT PRIMARY KEY,
        starboard_message_id TEXT NOT NULL,
        guild_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        stars INTEGER NOT NULL DEFAULT 0,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS afk_users (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        reason TEXT,
        since BIGINT NOT NULL,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS reminders (
        id SERIAL PRIMARY KEY,
        guild_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        message TEXT NOT NULL,
        remind_at BIGINT NOT NULL,
        sent BOOLEAN DEFAULT FALSE,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS tournaments (
        id SERIAL PRIMARY KEY,
        guild_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        message_id TEXT,
        host_id TEXT NOT NULL,
        title TEXT NOT NULL,
        game TEXT NOT NULL,
        max_players INTEGER NOT NULL DEFAULT 8,
        players JSONB NOT NULL DEFAULT '[]'::jsonb,
        rounds JSONB NOT NULL DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'open',
        champion_id TEXT,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS watchlist (
        id SERIAL PRIMARY KEY,
        guild_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        added_by TEXT NOT NULL,
        watched BOOLEAN DEFAULT FALSE,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_rep (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        rep INTEGER NOT NULL DEFAULT 0,
        last_given_at BIGINT DEFAULT 0,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS user_quests (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        day TEXT NOT NULL,
        messages INTEGER NOT NULL DEFAULT 0,
        trivia INTEGER NOT NULL DEFAULT 0,
        rep INTEGER NOT NULL DEFAULT 0,
        claimed_messages BOOLEAN DEFAULT FALSE,
        claimed_trivia BOOLEAN DEFAULT FALSE,
        claimed_rep BOOLEAN DEFAULT FALSE,
        PRIMARY KEY (guild_id, user_id, day)
      );

      CREATE TABLE IF NOT EXISTS user_quest_streaks (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        streak INTEGER NOT NULL DEFAULT 0,
        last_completed_day TEXT,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS predictions (
        id SERIAL PRIMARY KEY,
        message_id TEXT,
        channel_id TEXT NOT NULL,
        guild_id TEXT NOT NULL,
        author_id TEXT NOT NULL,
        question TEXT NOT NULL,
        option_a TEXT NOT NULL,
        option_b TEXT NOT NULL,
        stake INTEGER NOT NULL DEFAULT 50,
        bets JSONB NOT NULL DEFAULT '{}'::jsonb,
        status TEXT NOT NULL DEFAULT 'open',
        winner TEXT,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS gacha_inventory (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        item_name TEXT NOT NULL,
        rarity INTEGER NOT NULL,
        count INTEGER NOT NULL DEFAULT 1,
        PRIMARY KEY (guild_id, user_id, item_name)
      );

      CREATE TABLE IF NOT EXISTS gacha_pity (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        pity_4 INTEGER NOT NULL DEFAULT 0,
        pity_5 INTEGER NOT NULL DEFAULT 0,
        pulls INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS user_cyberware (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        xp_boost_until BIGINT NOT NULL DEFAULT 0,
        shields INTEGER NOT NULL DEFAULT 0,
        custom_title TEXT,
        title_unlocked BOOLEAN DEFAULT FALSE,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS user_duos (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        partner_id TEXT NOT NULL,
        shared_minutes INTEGER NOT NULL DEFAULT 0,
        paired_at BIGINT NOT NULL,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS calendar_events (
        id SERIAL PRIMARY KEY,
        guild_id TEXT NOT NULL,
        title TEXT NOT NULL,
        game TEXT NOT NULL,
        starts_at BIGINT NOT NULL,
        notes TEXT,
        created_by TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS playlist_tracks (
        id SERIAL PRIMARY KEY,
        guild_id TEXT NOT NULL,
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        genre TEXT NOT NULL,
        added_by TEXT NOT NULL,
        upvotes JSONB NOT NULL DEFAULT '[]'::jsonb,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vc_entrances (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        message TEXT NOT NULL,
        enabled BOOLEAN DEFAULT TRUE,
        PRIMARY KEY (guild_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS tier_votes (
        id SERIAL PRIMARY KEY,
        guild_id TEXT NOT NULL,
        topic TEXT NOT NULL,
        item_name TEXT NOT NULL,
        user_id TEXT NOT NULL,
        tier TEXT NOT NULL,
        UNIQUE (guild_id, topic, item_name, user_id)
      );

      CREATE TABLE IF NOT EXISTS stock_prices (
        guild_id TEXT NOT NULL,
        ticker TEXT NOT NULL,
        price INTEGER NOT NULL DEFAULT 100,
        prev_price INTEGER NOT NULL DEFAULT 100,
        updated_at BIGINT NOT NULL,
        PRIMARY KEY (guild_id, ticker)
      );

      CREATE TABLE IF NOT EXISTS stock_holdings (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        ticker TEXT NOT NULL,
        shares INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (guild_id, user_id, ticker)
      );

      CREATE TABLE IF NOT EXISTS showcases (
        id SERIAL PRIMARY KEY,
        message_id TEXT,
        channel_id TEXT NOT NULL,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        image_url TEXT NOT NULL,
        ratings JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS fortune_claims (
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        last_day TEXT NOT NULL,
        PRIMARY KEY (guild_id, user_id)
      );
    `);

    ready = true;
    console.log('[DB ONLINE] PostgreSQL connected and full schema verified.');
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

async function closeDB() {
  if (pool) {
    await pool.end().catch(() => {});
    pool = null;
    ready = false;
  }
}

module.exports = {
  initDB,
  isDBReady,
  query,
  closeDB,
  getPool: () => pool
};
