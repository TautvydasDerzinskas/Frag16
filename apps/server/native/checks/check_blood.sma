// Frag16 Server's blood plugin (plugins/frag16_blood.sma): that it runs on every AMX Mod X server with its setting, that
// the engine knows the blood stains it looks up, and its rules from frag16_blood.inc, which the plugin decides with.
#include <amxmodx>
#include <fakemeta>
#include "check.inc"
#include "frag16_blood.inc"

public plugin_init()
{
	register_plugin("Check: blood", "1.0", "Frag16 Server")
	check_expect("blood plugin runs")
	check_expect("blood server setting")
	check_expect("blood stains found")
	check_expect("blood choice from userinfo")
	check_expect("blood wanted")
	check_expect("blood effects")
	check_expect("blood decal numbers")
	check_expect("blood routes")
	check_expect("blood destinations")
}

public plugin_cfg()
{
	new plugin = is_plugin_loaded("frag16_blood.amxx", true), status[16], unused[2]
	if (plugin < 0) {
		check_fail("blood plugin runs", "frag16_blood.amxx isn't loaded")
	} else {
		get_plugin(plugin, unused, 0, unused, 0, unused, 0, unused, 0, status, charsmax(status))
		check_string("blood plugin runs", status, "running")
	}
	check_int("blood server setting", _:(get_cvar_pointer("frag16_blood") != 0 && get_cvar_num("frag16_blood") == 1), 1)

	// Every name the plugin looks up is a decal of this engine's, red and yellow alike.
	new missing = 0
	for (new i = 0; i < sizeof BLOOD_DECALS; i++) {
		if (engfunc(EngFunc_DecalIndex, BLOOD_DECALS[i]) < 0) {
			missing++
			check_fail("blood stains found", "%s isn't a decal", BLOOD_DECALS[i])
		}
	}
	if (!missing) check_pass("blood stains found")

	// "0" and "1" choose; unset, or anything else, leaves it to the server.
	check_int("blood choice from userinfo", (blood_choice("0") + 1) * 100 + (blood_choice("1") + 1) * 10 + (blood_choice("") + 1) + (blood_choice("yes") + 1), 120)
	// The player's own choice wins; without one, the server's.
	check_int("blood wanted", _:blood_wanted(BLOOD_OFF, 1) * 1000 + _:blood_wanted(BLOOD_ON, 0) * 100 + _:blood_wanted(BLOOD_SERVER, 1) * 10 + _:blood_wanted(BLOOD_SERVER, 0), 110)
	check_int("blood effects", _:blood_effect(TE_BLOODSPRITE) + _:blood_effect(TE_BLOOD) + _:blood_effect(TE_BLOODSTREAM) + _:blood_effect(TE_SPARKS) * 10 + _:decal_effect(TE_DECAL) * 100 + _:decal_effect(TE_WORLDDECALHIGH) * 100 + _:decal_effect(TE_PLAYERDECAL) * 1000, 203)
	check_int("blood decal numbers", decal_number(TE_DECAL, 7) * 1000 + decal_number(TE_WORLDDECALHIGH, 7), 7263)
	// Everyone wants it: as sent. No one: dropped. Some: copies.
	check_int("blood routes", blood_route(3, 3) * 100 + blood_route(0, 3) * 10 + blood_route(1, 3), BLOOD_PASS * 100 + BLOOD_DROP * 10 + BLOOD_SPLIT)
	check_int("blood destinations", _:blood_nearby(MSG_PVS) * 1000 + _:blood_nearby(MSG_BROADCAST) * 100 + _:blood_reliable(MSG_PAS_R) * 10 + _:blood_reliable(MSG_PVS), 1010)
}
