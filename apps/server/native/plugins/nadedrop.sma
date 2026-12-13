// Grenades drop like guns: G (the game's "drop") throws the grenade in hand on the floor for someone else to pick up,
// one at a time, and the dead drop every grenade they carried. The game refuses to drop grenades (their CanDrop is
// false), so this plugin says yes for a grenade whose pin isn't pulled. Dropping one of two flashbangs drops one and
// keeps the other in hand. Drops on death are the game's own (ReGameDLL's mp_nadedrops), turned on here.
#include <amxmodx>
#include <cstrike>
#include <fakemeta>
#include <hamsandwich>

new const GRENADES[][] = { "weapon_hegrenade", "weapon_flashbang", "weapon_smokegrenade" }

public plugin_init()
{
	register_plugin("Grenade drops", "1.0", "Frag16 Server")
	for (new i = 0; i < sizeof GRENADES; i++)
		RegisterHam(Ham_CS_Item_CanDrop, GRENADES[i], "can_drop")
	register_clcmd("drop", "cmd_drop")
}

public plugin_cfg()
{
	// 2 drops all of a dead player's grenades. A game library without the setting just keeps them.
	if (get_cvar_pointer("mp_nadedrops"))
		set_cvar_num("mp_nadedrops", 2)
}

// The game asks before every drop, a player's and its own.
public can_drop(grenade)
{
	// With the pin pulled, the grenade is being thrown.
	if (get_ent_data_float(grenade, "CBaseEntity", "m_flStartThrow") != 0.0)
		return HAM_IGNORED
	SetHamReturnInteger(1)
	return HAM_OVERRIDE
}

// "drop", or "drop weapon_flashbang": the game packs every grenade of a kind with the weapon, so with more than one,
// this drops one and hands the rest back.
public cmd_drop(id)
{
	if (!is_user_alive(id))
		return PLUGIN_CONTINUE
	new name[32], weapon
	read_argv(1, name, charsmax(name))
	if (name[0]) {
		weapon = get_weaponid(name)
	} else {
		weapon = get_user_weapon(id)
		get_weaponname(weapon, name, charsmax(name))
	}
	if (weapon != CSW_HEGRENADE && weapon != CSW_FLASHBANG && weapon != CSW_SMOKEGRENADE)
		return PLUGIN_CONTINUE
	new count = cs_get_user_bpammo(id, weapon)
	if (count <= 1 || !(pev(id, pev_weapons) & (1 << weapon)))
		return PLUGIN_CONTINUE

	new bool:held = get_user_weapon(id) == weapon
	cs_set_user_bpammo(id, weapon, 1)
	// The game's own drop, without this hook again.
	engclient_cmd(id, "drop", name)
	if (pev(id, pev_weapons) & (1 << weapon)) {
		// It refused (the pin is pulled, say): nothing left the player.
		cs_set_user_bpammo(id, weapon, count)
		return PLUGIN_HANDLED
	}
	if (give(id, name)) {
		cs_set_user_bpammo(id, weapon, count - 1)
		if (held)
			engclient_cmd(id, name)
	}
	return PLUGIN_HANDLED
}

// Gives a weapon as if the player walked over it; false if they couldn't take it.
bool:give(id, const classname[])
{
	new ent = engfunc(EngFunc_CreateNamedEntity, engfunc(EngFunc_AllocString, classname))
	if (!pev_valid(ent))
		return false
	new Float:origin[3]
	pev(id, pev_origin, origin)
	set_pev(ent, pev_origin, origin)
	set_pev(ent, pev_spawnflags, pev(ent, pev_spawnflags) | SF_NORESPAWN)
	dllfunc(DLLFunc_Spawn, ent)
	dllfunc(DLLFunc_Touch, ent, id)
	// A weapon taken stops being solid; one left on the floor is removed.
	if (pev(ent, pev_solid) != SOLID_NOT) {
		engfunc(EngFunc_RemoveEntity, ent)
		return false
	}
	return true
}
