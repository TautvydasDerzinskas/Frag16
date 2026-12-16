// Giving a weapon with a full backpack in CSDM and GunGame.
#if defined _frag16_weapons_included
	#endinput
#endif
#define _frag16_weapons_included

#include <amxmodx>
#include <cstrike>
#include <fun>
#include "frag16_hud.inc"

// The most backpack ammo each weapon takes, by CSW_ index.
stock const MAX_BPAMMO[] = {
	-1, 52, -1, 90, 1, 32, 1, 100, 90, 1, 120, 100, 100, 90, 90, 90, 100, 120, 30, 120, 200, 32, 90, 120, 90, 2, 35,
	90, 90, -1, 100
}

// Gives the weapon by classname with a full backpack, and returns its CSW_ index (0 for an unknown name).
stock frag16_give(id, const classname[])
{
	new weapon = get_weaponid(classname)
	if (!weapon) return 0
	give_item(id, classname)
	if (weapon < sizeof(MAX_BPAMMO) && MAX_BPAMMO[weapon] > 2) cs_set_user_bpammo(id, weapon, MAX_BPAMMO[weapon])
	return weapon
}
