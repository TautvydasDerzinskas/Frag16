// Classic's warmup from start to match: it reports itself while it runs, then restarts the round once, hands the
// match to the game's own rules and puts back what it changed.
#include <amxmodx>
#include "check_warmup.inc"

public plugin_init()
{
	register_plugin("Check: warmup cycle", "1.0", "Frag16 Server")
	check_expect("warmup reports itself")
	check_expect("warmup holds the round open")
	check_expect("warmup restarts once")
	check_expect("warmup ends in one new round")
	check_expect("warmup has no early commencement")
	check_expect("warmup hands the round to the game")
	check_expect("warmup puts back respawns and C4")
	warmup_init()
}

public plugin_cfg()
{
	warmup_short_round()
	set_task(2.0, "warmup_begin")
	set_task(7.0, "during")
	set_task(30.0, "after")
}

public during()
{
	check_int("warmup reports itself", get_cvar_num("frag16_warming_up"), 1)
	check_int("warmup holds the round open", get_cvar_num("mp_round_infinite"), 1)
}

public after()
{
	check_int("warmup restarts once", g_Restarts, 1)
	check_int("warmup ends in one new round", g_Rounds, 1)
	check_int("warmup has no early commencement", g_Commencing, 0)
	warmup_infinite_is("b", "warmup hands the round to the game")
	warmup_rules_restored("warmup puts back respawns and C4")
}
