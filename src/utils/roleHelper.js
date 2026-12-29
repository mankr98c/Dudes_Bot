/**
 * Helper utility to find or auto-create roles for THE DUDES server
 */

async function fetchRolesOnce(guild) {
  try {
    await guild.roles.fetch();
  } catch (err) {
    console.warn('[ROLE FETCH WARN] Could not refresh guild roles cache:', err.message);
  }
}

async function findRole(guild, roleConf, { refresh = true } = {}) {
  if (refresh) {
    await fetchRolesOnce(guild);
  }

  // Only consider assignable server roles (never @everyone or managed bot/boost/integration roles)
  const assignable = guild.roles.cache.filter(r => r.id !== guild.id && !r.managed);

  // 1. Check by ID if explicitly provided in .env
  if (roleConf.id) {
    const roleById = assignable.get(roleConf.id);
    if (roleById) return roleById;
  }

  // 2. Check by exact name match (case-insensitive)
  const exact = assignable.find(
    r => r.name.toLowerCase() === roleConf.name.toLowerCase()
  );
  if (exact) return exact;

  // 3. Check by exact alias match (case-insensitive; no partial includes() so bot roles aren't matched)
  if (Array.isArray(roleConf.aliases)) {
    const lowerAliases = roleConf.aliases.map(a => a.toLowerCase());
    const aliasMatch = assignable.find(r =>
      lowerAliases.includes(r.name.toLowerCase())
    );
    if (aliasMatch) return aliasMatch;
  }

  return null;
}

async function getOrCreateRole(guild, roleKey, roleConf, { refresh = true } = {}) {
  let role = await findRole(guild, roleConf, { refresh });
  if (role) return { role, created: false };

  // If role is missing, automatically create it!
  try {
    role = await guild.roles.create({
      name: roleConf.name,
      colors: { primaryColor: roleConf.color || 0x5865F2 },
      mentionable: true,
      reason: 'Auto-created by THE DUDES Bot for self-role picker'
    });
    console.log(`[ROLE AUTO-CREATED] Created role "${role.name}" (${role.id}) in ${guild.name}`);
    return { role, created: true };
  } catch (err) {
    console.error(`[ROLE CREATE ERROR] Failed to auto-create role "${roleConf.name}":`, err.message);
    return { role: null, created: false };
  }
}

module.exports = {
  fetchRolesOnce,
  findRole,
  getOrCreateRole
};
