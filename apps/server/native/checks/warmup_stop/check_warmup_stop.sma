// Turning frag16_warmup off during warmup ends it at once, with the same restart as when the clock runs out.
#include <amxmodx>
#include "check_warmup.inc"

public plugin_init()
{
	register_plugin("Check: warmup stopped", "1.0", "Frag16 Server")
	check_expect("warmup runs before it is stopped")
	check_expect("warmup stops at once")
	check_expect("warmup stopped restarts once")
	check_expect("warmup stopped hands the round to the game")
	warmup_init()
}

public plugin_cfg()
{
	warmup_short_round()
	set_task(2.0, "warmup_begin")
	set_task(7.0, "stop")
	set_task(10.0, "stopped")
	set_task(13.0, "handed")
}

public stop()
{
	check_int("warmup runs before it is stopped", get_cvar_num("frag16_warming_up"), 1)
	set_cvar_num("frag16_warmup", 0)
}

// A tick and a restart later, well before the quarter minute's clock would have run out.
public stopped()
{
	check_int("warmup stops at once", get_cvar_num("frag16_warming_up"), 0)
	check_int("warmup stopped restarts once", g_Restarts, 1)
}

public handed()
{
	warmup_infinite_is("b", "warmup stopped hands the round to the game")
}
