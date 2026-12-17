#include <amxmodx>
#include "check.inc"

public plugin_init()
{
	register_plugin("Check: Classic warmup", "1.0", "Frag16 Server")
	check_expect("no early commencement")
	check_expect("practice respawns")
	check_expect("practice has no C4")
	check_expect("bots alone do not start practice")
	set_task(2.0, "check_warmup")
}

public check_warmup()
{
	check_int("no early commencement", get_cvar_num("mp_round_infinite"), 1)
	check_int("practice respawns", get_cvar_num("mp_forcerespawn"), 1)
	check_int("practice has no C4", get_cvar_num("mp_give_player_c4"), 0)
	check_int("bots alone do not start practice", get_cvar_num("frag16_warming_up"), 0)
}
