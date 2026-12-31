const db = require('../db');
const { addCoins } = require('./economyHelper');
const { awardXP } = require('./xp');

const QUEST_DEFS = {
  messages: { label: '💬 Chat in the server', target: 5, coins: 100, xp: 75, col: 'messages', claimedCol: 'claimed_messages' },
  trivia: { label: '🧠 Win 1 Trivia question', target: 1, coins: 120, xp: 80, col: 'trivia', claimedCol: 'claimed_trivia' },
  rep: { label: '🤝 Give +1 /rep to a teammate', target: 1, coins: 100, xp: 60, col: 'rep', claimedCol: 'claimed_rep' }
};

function getISTDayStr(offsetDays = 0) {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000 + offsetDays * 86400 * 1000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}-${String(ist.getUTCDate()).padStart(2, '0')}`;
}

async function getQuestStatus(guildId, userId) {
  const day = getISTDayStr();
  if (!db.isDBReady()) {
    return { day, messages: 0, trivia: 0, rep: 0, claimed_messages: false, claimed_trivia: false, claimed_rep: false, streak: 0 };
  }
  const [qRes, sRes] = await Promise.all([
    db.query('SELECT * FROM user_quests WHERE guild_id = $1 AND user_id = $2 AND day = $3', [guildId, userId, day]),
    db.query('SELECT streak, last_completed_day FROM user_quest_streaks WHERE guild_id = $1 AND user_id = $2', [guildId, userId])
  ]);
  const q = qRes.rows[0] || {
    messages: 0, trivia: 0, rep: 0,
    claimed_messages: false, claimed_trivia: false, claimed_rep: false
  };
  const s = sRes.rows[0] || { streak: 0, last_completed_day: null };
  return { day, ...q, streak: Number(s.streak || 0), last_completed_day: s.last_completed_day };
}

async function trackQuestProgress(guild, member, kind) {
  if (!guild || !member || member.user?.bot || !db.isDBReady()) return null;
  const def = QUEST_DEFS[kind];
  if (!def) return null;

  const day = getISTDayStr();
  const res = await db.query(
    `INSERT INTO user_quests (guild_id, user_id, day, ${def.col})
     VALUES ($1, $2, $3, 1)
     ON CONFLICT (guild_id, user_id, day)
     DO UPDATE SET ${def.col} = user_quests.${def.col} + 1
     RETURNING *`,
    [guild.id, member.id, day]
  );
  const row = res.rows[0];
  if (!row) return null;

  let completed = false;
  let allDone = false;
  let streak = 0;

  if (!row[def.claimedCol] && Number(row[def.col]) >= def.target) {
    const claim = await db.query(
      `UPDATE user_quests SET ${def.claimedCol} = TRUE
       WHERE guild_id = $1 AND user_id = $2 AND day = $3 AND ${def.claimedCol} = FALSE
       RETURNING *`,
      [guild.id, member.id, day]
    );
    if (claim.rows[0]) {
      completed = true;
      await addCoins(guild.id, member.id, def.coins);
      await awardXP(guild, member, def.xp);
      const updated = claim.rows[0];
      if (updated.claimed_messages && updated.claimed_trivia && updated.claimed_rep) {
        allDone = true;
        const yesterday = getISTDayStr(-1);
        const sRes = await db.query(
          'SELECT streak, last_completed_day FROM user_quest_streaks WHERE guild_id = $1 AND user_id = $2',
          [guild.id, member.id]
        );
        const prev = sRes.rows[0];
        if (!prev || prev.last_completed_day !== day) {
          streak = prev && prev.last_completed_day === yesterday ? Number(prev.streak || 0) + 1 : 1;
          await db.query(
            `INSERT INTO user_quest_streaks (guild_id, user_id, streak, last_completed_day)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (guild_id, user_id)
             DO UPDATE SET streak = EXCLUDED.streak, last_completed_day = EXCLUDED.last_completed_day`,
            [guild.id, member.id, streak, day]
          );
          await addCoins(guild.id, member.id, 150);
        }
      }
    }
  }

  return { completed, def, allDone, streak };
}

module.exports = {
  QUEST_DEFS,
  getISTDayStr,
  getQuestStatus,
  trackQuestProgress
};
