// Frag16 Server's high ping kicker (plugins/ping_kicker.sma): that it runs when chosen, with its settings at their
// defaults, and its rules from ping_kicker.inc, which the plugin decides with.
#include <amxmodx>
#include "check.inc"
#include "ping_kicker.inc"

public plugin_init()
{
	register_plugin("Check: high ping kicker", "1.0", "Frag16 Server")
	check_expect("ping kicker plugin runs")
	check_expect("ping kicker settings start at their defaults")
	check_expect("ping kicker sets no packet loss limit by default")
	check_expect("ping kicker skips admins and the newly joined")
	check_expect("ping kicker counts a ping, or a packet loss when limited, above the limits")
	check_expect("ping kicker counts checks in a row above the limits")
	check_expect("ping kicker warns, then kicks")
	check_expect("ping kicker tells the seconds left")
}

public plugin_cfg()
{
	new plugin = is_plugin_loaded("ping_kicker.amxx", true), status[16], unused[2]
	if (plugin < 0) {
		check_fail("ping kicker plugin runs", "ping_kicker.amxx isn't loaded")
	} else {
		get_plugin(plugin, unused, 0, unused, 0, unused, 0, unused, 0, status, charsmax(status))
		check_string("ping kicker plugin runs", status, "running")
	}
	// 200 ms, 4 checks, 10 seconds apart.
	check_int("ping kicker settings start at their defaults", get_cvar_num("frag16_maxping") * 10000 + get_cvar_num("frag16_ping_checks") * 100 + get_cvar_num("frag16_ping_interval"), 2000410)
	check_int("ping kicker sets no packet loss limit by default", get_cvar_pointer("frag16_maxloss") ? get_cvar_num("frag16_maxloss") : -1, 0)

	// An admin is never checked; anyone else only once HP_GRACE seconds have passed.
	check_int("ping kicker skips admins and the newly joined", _:hp_checked(true, 600) * 100 + _:hp_checked(false, HP_GRACE - 1) * 10 + _:hp_checked(false, HP_GRACE), 1)
	// A ping above the limit counts and one at it doesn't; any loss is fine with no limit (0); above a limit it counts, at
	// it it doesn't; both count together.
	check_int("ping kicker counts a ping, or a packet loss when limited, above the limits", hp_over(201, 0, 200, 0) * 100000 + hp_over(200, 0, 200, 0) * 10000 + hp_over(100, 50, 200, 0) * 1000 + hp_over(100, 6, 200, 5) * 100 + hp_over(100, 5, 200, 5) * 10 + hp_over(250, 6, 200, 5), HP_OVER_PING * 100000 + HP_OVER_LOSS * 100 + (HP_OVER_PING | HP_OVER_LOSS))
	// Anything over the limits adds one; a check within them starts the count again.
	check_int("ping kicker counts checks in a row above the limits", hp_strikes(0, HP_OVER_PING) * 100 + hp_strikes(2, HP_OVER_LOSS) * 10 + hp_strikes(3, 0), 130)
	// Out of 4: nothing, a warning at 1 and 3, a kick at 4 and past it; with 1, the first check above kicks.
	check_int("ping kicker warns, then kicks", hp_action(0, 4) * 10000 + hp_action(1, 4) * 1000 + hp_action(3, 4) * 100 + hp_action(4, 4) * 10 + hp_action(1, 1), HP_WARN * 1000 + HP_WARN * 100 + HP_KICK * 10 + HP_KICK)
	check_int("ping kicker tells the seconds left", hp_seconds_left(1, 4, 10) * 10000 + hp_seconds_left(3, 4, 10) * 100 + hp_seconds_left(5, 4, 10), 301000)
}
