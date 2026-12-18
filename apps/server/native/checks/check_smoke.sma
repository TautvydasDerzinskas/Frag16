#include <amxmodx>
#include <fakemeta>
#include "check.inc"

public plugin_init()
{
	register_plugin("Check: smoke", "1.0", "Frag16 Server")
	check_expect("smoke ignores follow-up events")
	check_expect("smoke creates one bounded cloud")
	check_expect("smoke clears between rounds")
}

count_puffs()
{
	new ent, count
	while ((ent = engfunc(EngFunc_FindEntityByString, ent, "classname", "frag16_smoke"))) count++
	return count
}

emit_smoke(event, phase)
{
	new point[3]
	if (callfunc_begin("playback", "frag16_smoke.amxx") != 1) return
	callfunc_push_int(0)
	callfunc_push_int(0)
	callfunc_push_int(event)
	callfunc_push_float(0.0)
	callfunc_push_array(point, 3, false)
	callfunc_push_array(point, 3, false)
	callfunc_push_float(0.0)
	callfunc_push_float(0.0)
	callfunc_push_int(0)
	callfunc_push_int(phase)
	callfunc_push_int(0)
	callfunc_push_int(0)
	callfunc_end()
}

public plugin_cfg()
{
	new event = engfunc(EngFunc_PrecacheEvent, 1, "events/createsmoke.sc")
	emit_smoke(event, 4)
	emit_smoke(event + 1, 1)
	check_int("smoke ignores follow-up events", count_puffs(), 0)
	emit_smoke(event, 1)
	check_int("smoke creates one bounded cloud", count_puffs(), 13)
	if (callfunc_begin("clear_clouds", "frag16_smoke.amxx") == 1) callfunc_end()
	check_int("smoke clears between rounds", count_puffs(), 0)
}
