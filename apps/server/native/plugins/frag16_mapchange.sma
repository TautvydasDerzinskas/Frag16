// The host owns the pool and its clock. This plugin sees the exact round boundaries and sends
// reliable TextMsg lines to Frag16 clients, including those playing over plain UDP.
#include <amxmodx>
#include "mapchange.inc"

new g_Next[32], g_Deadline, g_Notice, g_WarnedAt
new bool:g_Continuous, bool:g_Round, bool:g_Decided, bool:g_Bomb

public plugin_init()
{
	register_plugin("Frag16 Map Change", "1.0", "Frag16 Server")
	register_srvcmd("frag16_rotation", "configure")
	register_event("HLTV", "new_round", "a", "1=0", "2=0")
	register_logevent("round_start", 2, "1=Round_Start")
	register_logevent("round_end", 2, "1=Round_End")
	register_logevent("bomb_planted", 3, "2=Planted_The_Bomb")
	register_event("SendAudio", "round_result", "a", "2=%!MRAD_terwin", "2=%!MRAD_ctwin", "2=%!MRAD_rounddraw")
	set_task(1.0, "tick", 0, _, _, "b")
	server_print("[Frag16] Map change plugin ready")
}

public configure()
{
	// Once players have left, finish the announced move even if the host edits the pool.
	if (g_Notice == ROT_CHANGE)
		return
	if (g_Notice != ROT_WAIT)
		client_print(0, print_console, "[frag16-map] clear")
	g_Notice = ROT_WAIT
	g_Next[0] = 0
	if (read_argc() != 4)
		return

	new map[32], deadline[16], continuous[2]
	read_argv(1, map, charsmax(map))
	read_argv(2, deadline, charsmax(deadline))
	read_argv(3, continuous, charsmax(continuous))
	if (!is_map_valid(map)) {
		server_print("[Frag16] Invalid rotation map %s", map)
		return
	}
	copy(g_Next, charsmax(g_Next), map)
	g_Deadline = str_to_num(deadline)
	g_Continuous = str_to_num(continuous) != 0
}

// The admin's "restart the map": the map clock starts over, so the notice and the pending change go until the host sends
// the new deadline (frag16_admin.sma tells it with "[Frag16] New game").
public frag16_new_game()
{
	if (g_Notice == ROT_CHANGE)
		return
	if (g_Notice != ROT_WAIT)
		client_print(0, print_console, "[frag16-map] clear")
	g_Notice = ROT_WAIT
	g_Next[0] = 0
	g_Decided = false
	g_Bomb = false
}

// HLTV arrives at the start of freeze time, Round_Start at its end.
public new_round()
{
	// The last round never got a result message: it is over anyway, so do not hold the map.
	if (g_Notice == ROT_LAST && !g_Decided) {
		g_Decided = true
		server_print("[Frag16] New round without a result; changing to %s", g_Next)
	} else if (g_Notice != ROT_LAST) {
		g_Decided = false
	}
	g_Bomb = false
	g_Round = true
	evaluate_rotation(get_cvar_num("mp_freezetime") + floatround(get_cvar_float("mp_roundtime") * 60.0))
}

public round_start()
{
	g_Round = true
}

public round_end()
{
	g_Round = false
	evaluate_rotation(0)
}

public bomb_planted()
{
	g_Bomb = true
	if (g_Notice == ROT_LAST)
		server_print("[Frag16] Bomb planted in the last round")
}

// A team won (bomb exploded or defused included) or the round was drawn.
public round_result()
{
	g_Decided = true
	g_Bomb = false
	if (g_Notice == ROT_LAST)
		server_print("[Frag16] Round decided; changing to %s", g_Next)
	evaluate_rotation(0)
}

public tick()
{
	evaluate_rotation(0)
}

bool:has_players()
{
	for (new id = 1; id <= MaxClients; id++) {
		if (is_user_connected(id) && !is_user_bot(id) && !is_user_hltv(id))
			return true
	}
	return false
}

evaluate_rotation(roundLength)
{
	if (!g_Next[0] || g_Notice == ROT_CHANGE)
		return
	// A deadline during practice belongs to the first live round. Empty servers still rotate.
	new bool:occupied = has_players()
	if (occupied && get_cvar_num("frag16_warming_up"))
		return
	new now = get_systime()
	new action = rotation_action(g_Deadline - now, roundLength, g_Round, g_Continuous, occupied, g_Notice, now - g_WarnedAt, g_Decided, g_Bomb)
	if (action == ROT_WAIT)
		return
	g_Notice = action
	g_WarnedAt = now
	if (action == ROT_LAST)
		server_print("[Frag16] Last round: waiting for a result")
	notice(0)
	// Allow reliable messages to reach players before changelevel replaces the connection.
	if (action == ROT_CHANGE)
		set_task(1.0, "change_level")
}

notice(id)
{
	if (g_Notice == ROT_CHANGE) {
		client_print(id, print_console, "[frag16-map] change %s", g_Next)
		return
	}
	if (g_Notice == ROT_LAST)
		client_print(id, print_chat, "[Frag16] Last round. Next map: %s.", g_Next)
	else
		client_print(id, print_chat, "[Frag16] Map changing soon. Next map: %s.", g_Next)
	client_print(id, print_console, "[frag16-map] %s %s", g_Notice == ROT_LAST ? "last" : "soon", g_Next)
}

public client_putinserver(id)
{
	if (g_Notice != ROT_WAIT && !is_user_bot(id) && !is_user_hltv(id))
		notice(id)
}

public change_level()
{
	// A new round began in the second since the announcement: wait for its result instead.
	if (g_Bomb && !g_Decided) {
		g_Notice = ROT_LAST
		return
	}
	server_cmd("changelevel %s", g_Next)
}
