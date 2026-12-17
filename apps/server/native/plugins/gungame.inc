// GunGame's rules, shared by frag16_gungame.sma and its runtime check (checks/check_gungame.sma): the ladder of
// weapons, the kills each level needs, and what a kill does to the killer's and the victim's levels. `guns` is the
// kills a gun level takes, as the host chooses (frag16_gg_kills): 1 to 3.
#if defined _frag16_gungame_included
	#endinput
#endif
#define _frag16_gungame_included

#include <amxmodx>

// The ladder from level 1 to the last: each level's weapon, by its classname.
stock const GG_LADDER[][] = {
	"weapon_glock18", "weapon_usp", "weapon_p228", "weapon_deagle", "weapon_fiveseven", "weapon_elite",
	"weapon_m3", "weapon_xm1014", "weapon_tmp", "weapon_mac10", "weapon_mp5navy", "weapon_ump45", "weapon_p90",
	"weapon_galil", "weapon_famas", "weapon_ak47", "weapon_scout", "weapon_m4a1", "weapon_sg552", "weapon_aug",
	"weapon_m249", "weapon_hegrenade", "weapon_knife"
}
#define GG_LEVELS sizeof(GG_LADDER)

enum
{
	GG_NOTHING,   // A kill that doesn't count: another weapon than the level's.
	GG_KILL,      // One more kill on this level.
	GG_LEVEL_UP,  // The level's last kill: on to the next weapon.
	GG_STEAL,     // A knife kill below the last level: the killer goes up, the victim down.
	GG_WIN        // A knife kill on the last level.
}

// The kills a gun level takes unless the host chooses otherwise.
#define GG_GUN_KILLS 2

// Kills a level needs: one for the grenade and the knife, `guns` for a gun.
stock gg_need(level, guns = GG_GUN_KILLS)
{
	if (level >= GG_LEVELS - 1) return 1
	return guns
}

// The weapon's name as DeathMsg gives it for a kill on `level` (1 to GG_LEVELS): "ak47", "grenade" for the HE grenade.
stock gg_kill_name(level, name[], len)
{
	if (equal(GG_LADDER[level - 1], "weapon_hegrenade")) copy(name, len, "grenade")
	else copy(name, len, GG_LADDER[level - 1][7])
}

// What a kill with `weapon` (DeathMsg's name) does: changes the killer's `level` and `kills` and the victim's
// `victimLevel` as it says, and returns GG_NOTHING to GG_WIN.
stock gg_kill(&level, &kills, &victimLevel, const weapon[], guns = GG_GUN_KILLS)
{
	new knife = equal(weapon, "knife")
	if (level >= GG_LEVELS) return knife ? GG_WIN : GG_NOTHING
	if (knife) {
		if (victimLevel > 1) victimLevel--
		level++
		kills = 0
		return GG_STEAL
	}
	new name[16]
	gg_kill_name(level, name, charsmax(name))
	if (!equal(weapon, name)) return GG_NOTHING
	if (++kills < gg_need(level, guns)) return GG_KILL
	level++
	kills = 0
	return GG_LEVEL_UP
}

// The strip and TAB break ties the same way, including simultaneous spawns.
stock bool:gg_ahead(a, b, const levels[], const Float:reached[])
{
	if (levels[a] != levels[b]) return levels[a] > levels[b]
	if (reached[a] != reached[b]) return reached[a] < reached[b]
	return a < b
}

// The leader: the highest level, and of those the first to reach it (`reached`, game time). 0 with no one on a level.
stock gg_leader(const levels[], const Float:reached[], count)
{
	new leader = 0
	for (new id = 1; id < count; id++) {
		if (levels[id] < 1) continue
		if (!leader || gg_ahead(id, leader, levels, reached))
			leader = id
	}
	return leader
}
