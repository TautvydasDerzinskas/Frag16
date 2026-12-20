// With frag16_warmup 0 in amxx.cfg from the start, the plugin does nothing: the game's own start happens and the
// host's settings stay as they were.
#include <amxmodx>
#include "check_warmup.inc"

public plugin_init()
{
	register_plugin("Check: warmup off", "1.0", "Frag16 Server")
	check_expect("warmup off starts no warmup")
	check_expect("warmup off keeps the host's round setting")
	check_expect("warmup off keeps respawns and C4")
	check_expect("warmup off leaves the game's own start")
	warmup_init()
}

public plugin_cfg()
{
	warmup_short_round()
	set_task(2.0, "warmup_begin")
	set_task(10.0, "after")
}

public after()
{
	check_int("warmup off starts no warmup", get_cvar_num("frag16_warming_up"), 0)
	warmup_infinite_is(g_Infinite, "warmup off keeps the host's round setting")
	warmup_rules_restored("warmup off keeps respawns and C4")
	// The warmup plugin's restart would be one "Game will restart in"; the game's own start is "Game Commencing".
	check_int("warmup off leaves the game's own start", g_Restarts, 0)
}
