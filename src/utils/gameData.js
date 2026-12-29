const VALORANT_MAPS = [
  'Ascent', 'Bind', 'Breeze', 'Fracture', 'Haven', 'Icebox',
  'Lotus', 'Pearl', 'Split', 'Sunset', 'Abyss', 'Corrode'
];

const VALORANT_AGENTS = [
  'Astra', 'Breach', 'Brimstone', 'Chamber', 'Clove', 'Cypher',
  'Deadlock', 'Fade', 'Gekko', 'Harbor', 'Iso', 'Jett', 'KAY/O',
  'Killjoy', 'Neon', 'Omen', 'Phoenix', 'Raze', 'Reyna', 'Sage',
  'Skye', 'Sova', 'Tejo', 'Viper', 'Vyse', 'Waylay', 'Yoru'
];

const APEX_LEGENDS = [
  'Alter', 'Ash', 'Ballistic', 'Bangalore', 'Bloodhound', 'Catalyst',
  'Caustic', 'Conduit', 'Crypto', 'Fuse', 'Gibraltar', 'Horizon',
  'Lifeline', 'Loba', 'Mad Maggie', 'Mirage', 'Newcastle', 'Octane',
  'Pathfinder', 'Rampart', 'Revenant', 'Seer', 'Sparrow', 'Valkyrie',
  'Vantage', 'Wattson', 'Wraith'
];

const APEX_DROPS = [
  'World\'s Edge — Fragment', 'World\'s Edge — Skyhook', 'World\'s Edge — Lava Siphon',
  'World\'s Edge — Thermal Station', 'World\'s Edge — Countdown',
  'Storm Point — Command Center', 'Storm Point — Cascade Falls', 'Storm Point — Mill',
  'Storm Point — Barometer', 'Storm Point — Checkpoint',
  'Olympus — Estates', 'Olympus — Energy Depot', 'Olympus — Fight Night',
  'Olympus — Bonsai Plaza', 'Olympus — Hammond Labs',
  'Kings Canyon — Market', 'Kings Canyon — Crash Site', 'Kings Canyon — Spotted Lake',
  'Broken Moon — Terraformer', 'Broken Moon — Perpetual Core', 'E-District — Neon Square'
];

const FORTNITE_DROPS = [
  'Tilted-style Hot Drop (Center POI)', 'Edge Named POI — Loot & Rotate',
  'High-Ground Named POI', 'Named POI Closest to Bus',
  'Named POI Farthest from Bus', 'Vault / Boss Location',
  'Small Unnamed Landmark', 'Coast / Beach Rotation Drop'
];

// Genshin server reset hour in UTC (04:00 local server time)
// Asia: UTC+8 => 20:00 UTC | EU: UTC+1 => 03:00 UTC | NA: UTC-5 => 09:00 UTC
const GENSHIN_REGIONS = {
  asia: { label: 'Asia (UTC+8)', resetHourUTC: 20, offsetHours: 8 },
  eu: { label: 'Europe (UTC+1)', resetHourUTC: 3, offsetHours: 1 },
  na: { label: 'America (UTC-5)', resetHourUTC: 9, offsetHours: -5 }
};

function getNextDailyResetUnix(regionKey = 'asia') {
  const region = GENSHIN_REGIONS[regionKey] || GENSHIN_REGIONS.asia;
  const now = new Date();
  const next = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    region.resetHourUTC,
    0,
    0
  ));
  if (next.getTime() <= now.getTime()) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return Math.floor(next.getTime() / 1000);
}

function getNextWeeklyResetUnix(regionKey = 'asia') {
  const region = GENSHIN_REGIONS[regionKey] || GENSHIN_REGIONS.asia;
  // Weekly reset is Monday 04:00 server time
  const nowMs = Date.now();
  const offsetMs = region.offsetHours * 3600 * 1000;
  const serverNow = new Date(nowMs + offsetMs);
  const day = serverNow.getUTCDay(); // 0=Sun, 1=Mon, ...
  let daysUntilMon = (1 - day + 7) % 7;

  const candidateServer = new Date(Date.UTC(
    serverNow.getUTCFullYear(),
    serverNow.getUTCMonth(),
    serverNow.getUTCDate() + daysUntilMon,
    4,
    0,
    0
  ));
  if (candidateServer.getTime() <= serverNow.getTime()) {
    candidateServer.setUTCDate(candidateServer.getUTCDate() + 7);
  }
  return Math.floor((candidateServer.getTime() - offsetMs) / 1000);
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

module.exports = {
  VALORANT_MAPS,
  VALORANT_AGENTS,
  APEX_LEGENDS,
  APEX_DROPS,
  FORTNITE_DROPS,
  GENSHIN_REGIONS,
  getNextDailyResetUnix,
  getNextWeeklyResetUnix,
  pickRandom
};
