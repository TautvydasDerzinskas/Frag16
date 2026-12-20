// What the warmup checks (warmup/, warmup_stop/, warmup_off/, war3ft_warmup/) share. Each runs in a server of its own
// with the round at its shortest (a quarter minute): two fake clients join, one a side, and warmup starts through the
// plugin's entry point, as bots alone never start it. They count what the game reports, from the moment warmup starts:
// new rounds, "Game will restart in" (which War3FT resets its levels on) and "Game Commencing" (the early restart).
#if defined _frag16_check_warmup_included
	#endinput
#endif
#define _frag16_check_warmup_included

#include <amxmodx>
#include "check.inc"
#include "check_game.inc"

new g_Rounds, g_Restarts, g_Commencing
new bool:g_Counting
new g_Infinite[16], g_Respawn, g_C4

stock warmup_init()
{
	check_bots_init()
	register_event("HLTV", "warmup_round", "a", "1=0", "2=0")
	// Exactly: each restart also prints #Game_will_restart_in_console, which "contains" would count again.
	register_event("TextMsg", "warmup_restart", "a", "2=#Game_will_restart_in")
	register_event("TextMsg", "warmup_commence", "a", "2&#Game_C")
	// What the host set, before the warmup plugin changes it.
	get_cvar_string("mp_round_infinite", g_Infinite, charsmax(g_Infinite))
	g_Respawn = get_cvar_num("mp_forcerespawn")
	g_C4 = get_cvar_num("mp_give_player_c4")
}

// The server's own settings (server.cfg) may follow plugin_init, so the shortest round is set once plugins are
// configured, before the warmup plugin's first tick.
stock warmup_short_round()
{
	set_cvar_float("mp_roundtime", 0.25)
}

public warmup_round()
{
	if (g_Counting) g_Rounds++
}

public warmup_restart()
{
	if (g_Counting) g_Restarts++
}

public warmup_commence()
{
	if (g_Counting) g_Commencing++
}

// One player a side, and warmup started through the plugin.
public warmup_begin()
{
	g_Counting = true
	new first = check_add_bot("Frag16 Server T"), second = check_add_bot("Frag16 Server CT")
	if (first) check_join(first, "1")
	if (second) check_join(second, "2")
	callfunc_begin("frag16_warmup_start", "frag16_warmup.amxx")
	callfunc_end()
}

stock warmup_infinite_is(const expected[], const name[])
{
	new value[16]
	get_cvar_string("mp_round_infinite", value, charsmax(value))
	check_string(name, value, expected)
}

stock warmup_rules_restored(const name[])
{
	if (get_cvar_num("mp_forcerespawn") == g_Respawn && get_cvar_num("mp_give_player_c4") == g_C4) check_pass(name)
	else check_fail(name, "mp_forcerespawn %d (was %d), mp_give_player_c4 %d (was %d)", get_cvar_num("mp_forcerespawn"), g_Respawn, get_cvar_num("mp_give_player_c4"), g_C4)
}
