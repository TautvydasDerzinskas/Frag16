// CSDM's guns, shared by frag16_csdm.sma and its runtime check (checks/check_csdm.sma): the primary weapons and the
// pistols a player may take, by the names "csdm_guns" takes (a classname without "weapon_").
#if defined _frag16_csdm_included
	#endinput
#endif
#define _frag16_csdm_included

#include <amxmodx>

stock const DM_PRIMARY[][] = {
	"ak47", "m4a1", "awp", "famas", "galil", "aug", "sg552", "scout", "mp5navy", "ump45", "p90", "mac10", "tmp", "m3",
	"xm1014", "m249", "g3sg1", "sg550"
}
stock const DM_PISTOL[][] = { "deagle", "usp", "glock18", "p228", "fiveseven", "elite" }
// Their names in the regular game's menus, in the same order.
stock const DM_PRIMARY_NAMES[][] = {
	"AK-47", "M4A1", "AWP", "FAMAS", "Galil", "AUG", "SG 552", "Scout", "MP5", "UMP45", "P90", "MAC-10", "TMP",
	"M3 shotgun", "XM1014 shotgun", "M249", "G3SG1", "SG 550"
}
stock const DM_PISTOL_NAMES[][] = { "Desert Eagle", "USP", "Glock", "P228", "Five-SeveN", "Dual Elites" }

// The primary weapon's index in DM_PRIMARY, -1 for "-" (none), -2 for a name that isn't there.
stock dm_primary(const name[])
{
	if (equal(name, "-")) return -1
	for (new i = 0; i < sizeof(DM_PRIMARY); i++)
		if (equal(name, DM_PRIMARY[i])) return i
	return -2
}

// The pistol's index in DM_PISTOL, -1 for "-" (the team's own), -2 for a name that isn't there.
stock dm_pistol(const name[])
{
	if (equal(name, "-")) return -1
	for (new i = 0; i < sizeof(DM_PISTOL); i++)
		if (equal(name, DM_PISTOL[i])) return i
	return -2
}
