// Fakemeta on the Apple Silicon runtime: entity fields of each type, engine calls and forwards, as Zombie Plague
// uses them.
#include <amxmodx>
#include <fakemeta>
#include "check.inc"

new g_ModelEntity, g_ModelSeen[64]

public plugin_init()
{
	register_plugin("Check: fakemeta", "1.0", "Frag16 Server")
	check_expect("fakemeta float field")
	check_expect("fakemeta float field read as an integer")
	check_expect("fakemeta vector field")
	check_expect("fakemeta integer field")
	check_expect("fakemeta string field")
	check_expect("fakemeta engine call")
	check_expect("fakemeta forward from the game")
	register_forward(FM_SetModel, "on_set_model")
}

public plugin_cfg()
{
	new ent = engfunc(EngFunc_CreateNamedEntity, engfunc(EngFunc_AllocString, "info_target"))
	if (!pev_valid(ent)) {
		check_fail("fakemeta float field", "could not create an entity")
		return
	}

	set_pev(ent, pev_health, 1800.5)
	new Float:health
	pev(ent, pev_health, health)
	check_float("fakemeta float field", health, 1800.5)
	// Without a by-reference argument, pev returns a float field truncated to an integer.
	check_int("fakemeta float field read as an integer", pev(ent, pev_health), 1800)

	set_pev(ent, pev_origin, Float:{12.5, -64.0, 300.25})
	new Float:origin[3]
	pev(ent, pev_origin, origin)
	if (origin[0] == 12.5 && origin[1] == -64.0 && origin[2] == 300.25) check_pass("fakemeta vector field")
	else check_fail("fakemeta vector field", "got %f %f %f", origin[0], origin[1], origin[2])

	set_pev(ent, pev_iuser1, -5)
	check_int("fakemeta integer field", pev(ent, pev_iuser1), -5)

	set_pev(ent, pev_classname, "frag16_check")
	new classname[32]
	pev(ent, pev_classname, classname, charsmax(classname))
	check_string("fakemeta string field", classname, "frag16_check")

	engfunc(EngFunc_SetSize, ent, Float:{-16.0, -16.0, -36.0}, Float:{16.0, 16.0, 36.0})
	new Float:size[3]
	pev(ent, pev_size, size)
	if (size[0] == 32.0 && size[1] == 32.0 && size[2] == 72.0) check_pass("fakemeta engine call")
	else check_fail("fakemeta engine call", "size %f %f %f", size[0], size[1], size[2])

	engfunc(EngFunc_RemoveEntity, ent)

	// Forwards see the game's own engine calls: spawning a knife makes the game set its world model.
	new knife = engfunc(EngFunc_CreateNamedEntity, engfunc(EngFunc_AllocString, "weapon_knife"))
	g_ModelEntity = knife
	dllfunc(DLLFunc_Spawn, knife)
	if (g_ModelSeen[0]) check_string("fakemeta forward from the game", g_ModelSeen, "models/w_knife.mdl")
	else check_fail("fakemeta forward from the game", "FM_SetModel did not fire")
	engfunc(EngFunc_RemoveEntity, knife)
}

public on_set_model(ent, const model[])
{
	if (ent == g_ModelEntity) copy(g_ModelSeen, charsmax(g_ModelSeen), model)
	return FMRES_IGNORED
}
