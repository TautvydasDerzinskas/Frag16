// Frag16 Server's grenade drops (plugins/nadedrop.sma): that it runs, that the game now lets grenades drop (but not
// with the pin pulled, and not the knife), and that the dead drop all their grenades.
#include <amxmodx>
#include <fakemeta>
#include <hamsandwich>
#include "check.inc"

public plugin_init()
{
	register_plugin("Check: grenade drops", "1.0", "Frag16 Server")
	check_expect("grenade drops plugin runs")
	check_expect("grenades may drop, the knife may not")
	check_expect("no drop with the pin pulled")
	check_expect("the dead drop all grenades")
}

public plugin_cfg()
{
	new plugin = is_plugin_loaded("nadedrop.amxx", true), status[16], unused[2]
	if (plugin < 0) {
		check_fail("grenade drops plugin runs", "nadedrop.amxx isn't loaded")
	} else {
		get_plugin(plugin, unused, 0, unused, 0, unused, 0, unused, 0, status, charsmax(status))
		check_string("grenade drops plugin runs", status, "running")
	}

	// A flashbang, a smoke grenade and an AK-47 may drop; the knife may not (the game's own answer).
	check_int("grenades may drop, the knife may not",
		can_drop("weapon_flashbang") * 1000 + can_drop("weapon_smokegrenade") * 100 + can_drop("weapon_ak47") * 10 + can_drop("weapon_knife"), 1110)

	new nade = create("weapon_hegrenade")
	set_ent_data_float(nade, "CBaseEntity", "m_flStartThrow", 1.0)
	check_int("no drop with the pin pulled", ExecuteHamB(Ham_CS_Item_CanDrop, nade), 0)
	engfunc(EngFunc_RemoveEntity, nade)

	check_int("the dead drop all grenades", get_cvar_num("mp_nadedrops"), 2)
}

create(const classname[])
{
	return engfunc(EngFunc_CreateNamedEntity, engfunc(EngFunc_AllocString, classname))
}

can_drop(const classname[])
{
	new ent = create(classname)
	if (!pev_valid(ent))
		return -1
	new allowed = ExecuteHamB(Ham_CS_Item_CanDrop, ent)
	engfunc(EngFunc_RemoveEntity, ent)
	return allowed
}
