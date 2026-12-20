// Turning frag16_warmup off during warmup ends it at once, with the same restart as when the clock runs out.
#include <amxmodx>
#include "check_warmup.inc"

#define TASK_WAIT 1

new Float:g_Deadline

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
}

// Warmup starts on the warmup plugin's tick after 2s, so its quarter minute's clock would run out at about 18s.
public stop()
{
	check_int("warmup runs before it is stopped", get_cvar_num("frag16_warming_up"), 1)
	set_cvar_num("frag16_warmup", 0)
	// The plugin sees the switch on its next tick and the game restarts a second later: on a slow server, later still.
	// Wait for it, but give up well before the clock would have ended warmup anyway.
	g_Deadline = get_gametime() + 7.0
	set_task(0.5, "stopped", TASK_WAIT, _, _, "b")
}

public stopped()
{
	if (get_cvar_num("frag16_warming_up") && get_gametime() < g_Deadline) return
	remove_task(TASK_WAIT)
	check_int("warmup stops at once", get_cvar_num("frag16_warming_up"), 0)
	set_task(3.0, "handed")
}

// Later, so that a second restart would be counted.
public handed()
{
	check_int("warmup stopped restarts once", g_Restarts, 1)
	warmup_infinite_is("b", "warmup stopped hands the round to the game")
}
