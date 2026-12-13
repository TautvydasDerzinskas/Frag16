// Gamedata on the Apple Silicon runtime: member offsets measured from ReGameDLL's headers, read back from values the
// game itself wrote. The checks server runs de_dust2.
#include <amxmodx>
#include <fakemeta>
#include "check.inc"

public plugin_init()
{
	register_plugin("Check: gamedata", "1.0", "Frag16 Server")
	check_expect("gamedata weapon member")
	check_expect("gamedata weapon member set by a subclass")
	check_expect("gamedata game rules member")
}

public plugin_cfg()
{
	// CKnife::Spawn sets m_iId.
	new knife = spawn_weapon("weapon_knife")
	check_int("gamedata weapon member", get_ent_data(knife, "CBasePlayerItem", "m_iId"), CSW_KNIFE)
	engfunc(EngFunc_RemoveEntity, knife)

	// CAK47::Spawn sets m_iDefaultAmmo to AK47_DEFAULT_GIVE.
	new rifle = spawn_weapon("weapon_ak47")
	check_int("gamedata weapon member set by a subclass", get_ent_data(rifle, "CBasePlayerWeapon", "m_iDefaultAmmo"), 30)
	engfunc(EngFunc_RemoveEntity, rifle)

	// CHalfLifeMultiplay::ServerActivate notes the map's bomb sites. fakemeta reaches the game rules through ReGameDLL.
	check_int("gamedata game rules member", get_gamerules_int("CHalfLifeMultiplay", "m_bMapHasBombTarget"), 1)
}

spawn_weapon(const classname[])
{
	new ent = engfunc(EngFunc_CreateNamedEntity, engfunc(EngFunc_AllocString, classname))
	dllfunc(DLLFunc_Spawn, ent)
	return ent
}
