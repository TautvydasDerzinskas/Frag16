// A map change in a game with rounds, from the last round to changelevel, with the host's freeze time at 0: the last
// round ends as any other, the next one starts with everyone frozen, and the map changes before anyone can move.
#include "check_mapchange.inc"

new bool:g_Last, bool:g_NewRound, bool:g_Moving
new Float:g_NewRoundAt, Float:g_At[2][3]

public plugin_init()
{
	register_plugin("Check: map change", "1.0", "Frag16 Server")
	if (map_changed()) return
	check_expect("map change waits for the last round")
	check_expect("map change lets the last round end")
	check_expect("map change freezes the new round")
	check_expect("map change stops frozen players")
	check_expect("map change puts back the host's freeze time")
	check_expect("map change comes 5 seconds into the freeze")
	check_bots_init()
	register_event("HLTV", "new_round", "a", "1=0", "2=0")
	register_logevent("round_start", 2, "1=Round_Start")
	set_task(2.0, "begin")
}

public begin()
{
	set_cvar_num("mp_freezetime", 0)
	set_cvar_num("mp_round_restart_delay", 3)
	add_players()
	// The game starts the match a few seconds after both teams have a player.
	set_task(8.0, "last_round")
}

public last_round()
{
	schedule_change(-1, false)
	set_task(2.5, "end_round")
}

public end_round()
{
	check_pass("map change waits for the last round")
	g_Last = true
	if (!check_kill(g_First, g_Second)) check_fail("map change lets the last round end", "the player did not die")
}

public new_round()
{
	if (!g_Last || g_NewRound) return
	g_NewRound = true
	g_NewRoundAt = get_gametime()
	check_pass("map change lets the last round end")
	g_CheckForward = 250.0
	set_task(1.0, "frozen")
	set_task(3.0, "still")
}

public round_start()
{
	if (g_NewRound) g_Moving = true
}

public frozen()
{
	new Float:first, Float:second
	pev(g_First, pev_maxspeed, first)
	pev(g_Second, pev_maxspeed, second)
	pev(g_First, pev_origin, g_At[0])
	pev(g_Second, pev_origin, g_At[1])
	// The game's own freeze: a speed of 1.
	if (is_user_alive(g_First) && is_user_alive(g_Second) && first == 1.0 && second == 1.0) check_pass("map change freezes the new round")
	else check_fail("map change freezes the new round", "alive %d and %d, speeds %.0f and %.0f", is_user_alive(g_First), is_user_alive(g_Second), first, second)
	check_int("map change puts back the host's freeze time", get_cvar_num("mp_freezetime"), 0)
}

public still()
{
	new Float:first = moved(g_First, g_At[0]), Float:second = moved(g_Second, g_At[1])
	if (first < 5.0 && second < 5.0) check_pass("map change stops frozen players")
	else check_fail("map change stops frozen players", "moved %.0f and %.0f units", first, second)
}

public plugin_end()
{
	if (map_changed()) return
	mark_change()
	new Float:after = get_gametime() - g_NewRoundAt
	if (g_NewRound && !g_Moving && after > 4.5 && after < 5.9) check_pass("map change comes 5 seconds into the freeze")
	else check_fail("map change comes 5 seconds into the freeze", "new round %d, %.1f seconds ago, freeze over %d", g_NewRound, after, g_Moving)
}
