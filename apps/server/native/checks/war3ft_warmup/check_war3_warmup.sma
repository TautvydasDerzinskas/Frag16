// War3FT's warmup: the plugin runs beside War3FT, and its restart is the "Game will restart in" message War3FT
// resets its Quick XP levels on (on_GameRestart, then WC3_ResetGame at the next round). The game's early
// "Game Commencing" restart doesn't happen.
#include <amxmodx>
#include "check_warmup.inc"

public plugin_init()
{
	register_plugin("Check: War3FT warmup", "1.0", "Frag16 Server")
	check_expect("war3ft warmup plugins run")
	check_expect("war3ft warmup reports itself")
	check_expect("war3ft warmup restarts once")
	check_expect("war3ft warmup ends in one new round")
	check_expect("war3ft warmup has no early commencement")
	check_expect("war3ft warmup hands the round to the game")
	warmup_init()
}

public plugin_cfg()
{
	check_plugins_run("war3ft warmup plugins run")
	warmup_short_round()
	set_task(2.0, "warmup_begin")
	set_task(7.0, "during")
	set_task(30.0, "after")
}

public during()
{
	check_int("war3ft warmup reports itself", get_cvar_num("frag16_warming_up"), 1)
}

public after()
{
	check_int("war3ft warmup restarts once", g_Restarts, 1)
	check_int("war3ft warmup ends in one new round", g_Rounds, 1)
	check_int("war3ft warmup has no early commencement", g_Commencing, 0)
	warmup_infinite_is("b", "war3ft warmup hands the round to the game")
}
