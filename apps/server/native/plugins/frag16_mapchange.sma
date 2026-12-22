// The host owns the pool and its clock. This plugin sees the exact round boundaries and sends
// reliable TextMsg lines to Frag16 clients, including those playing over plain UDP.
//
// Everyone is frozen for the last seconds before the change. With rounds, that is the next round's own freeze time,
// held long enough. CSDM and GunGame have no new round, so the plugin freezes the players itself.
#include <amxmodx>
#include <fakemeta>
#include "mapchange.inc"

#define TASK_LEAVE 1
#define TASK_FREEZETIME 2

new g_Next[32], g_Deadline, g_Notice, g_WarnedAt, g_RoundOverAt
new bool:g_Continuous, bool:g_Round, bool:g_Decided, bool:g_Bomb, bool:g_Forced
new Float:g_ChangeAt
// The host's mp_freezetime while a round is held, and whether it is.
new g_FreezeTime[16], bool:g_Held
// The hook that freezes players without rounds, 0 when off, and the players it froze.
new g_FreezeHook, bool:g_Frozen[MAX_PLAYERS + 1]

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

// Cvars survive changelevel.
public plugin_end()
{
	restore_freeze_time()
}

// Entry point for the runtime checks, which have only bots: they count as players.
public frag16_mapchange_force()
{
	g_Forced = true
}

// Withdraws the pending change and its freeze. False once players were told to leave: that move is finished.
bool:cancel_change()
{
	if (g_Notice == ROT_CHANGE)
		return false
	if (g_Notice != ROT_WAIT)
		client_print(0, print_console, "[frag16-map] clear")
	remove_task(TASK_LEAVE)
	unfreeze_players()
	g_Notice = ROT_WAIT
	g_Next[0] = 0
	return true
}

public configure()
{
	if (!cancel_change())
		return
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
	if (!cancel_change())
		return
	g_Decided = false
	g_Bomb = false
}

// HLTV arrives at the start of freeze time, before the game reads mp_freezetime. Round_Start comes at its end.
public new_round()
{
	// The last round never got a result message: it is over anyway, so do not hold the map.
	if (g_Notice == ROT_LAST && !g_Decided)
		server_print("[Frag16] New round without a result")
	g_Decided = false
	g_Bomb = false
	g_Round = true
	// The game restarted the round during the freeze.
	if (g_Notice == ROT_FREEZE && !g_Continuous)
		hold_round()
	evaluate_rotation(get_cvar_num("mp_freezetime") + floatround(get_cvar_float("mp_roundtime") * 60.0), true)
}

public round_start()
{
	g_Round = true
}

public round_end()
{
	g_Round = false
	g_RoundOverAt = get_systime()
	evaluate_rotation()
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
	g_RoundOverAt = get_systime()
	if (g_Notice == ROT_LAST)
		server_print("[Frag16] Round decided; changing to %s as the next one starts", g_Next)
	evaluate_rotation()
}

public tick()
{
	evaluate_rotation()
}

bool:has_players()
{
	if (g_Forced)
		return true
	for (new id = 1; id <= MaxClients; id++) {
		if (is_user_connected(id) && !is_user_bot(id) && !is_user_hltv(id))
			return true
	}
	return false
}

evaluate_rotation(roundLength = 0, bool:newRound = false)
{
	if (!g_Next[0] || g_Notice >= ROT_FREEZE)
		return
	// A deadline during practice belongs to the first live round. Empty servers still rotate.
	new bool:occupied = has_players()
	if (occupied && get_cvar_num("frag16_warming_up"))
		return
	new now = get_systime()
	new bool:stalled = rotation_stalled(now - max(g_RoundOverAt, g_Deadline), get_cvar_float("mp_round_restart_delay"))
	new action = rotation_action(g_Deadline - now, roundLength, g_Round, g_Continuous, occupied, g_Notice, now - g_WarnedAt, g_Decided, g_Bomb, newRound, stalled)
	if (action == ROT_WAIT)
		return
	if (action == ROT_CHANGE) {
		leave_map()
		return
	}
	g_Notice = action
	g_WarnedAt = now
	if (action == ROT_LAST)
		server_print("[Frag16] Last round: waiting for a result")
	else if (action == ROT_FREEZE)
		start_freeze()
	notice(0)
}

start_freeze()
{
	server_print("[Frag16] Players frozen; changing to %s in %d seconds", g_Next, FREEZE_SECONDS)
	g_ChangeAt = get_gametime() + float(FREEZE_SECONDS)
	set_task(float(FREEZE_SECONDS - LEAVE_SECONDS), "leave_map", TASK_LEAVE)
	if (!g_Continuous)
		hold_round()
	else if (!g_FreezeHook)
		g_FreezeHook = register_forward(FM_CmdStart, "freeze_player")
}

// The round that starts now stays frozen until the map changes, however short the host's freeze time. The game reads
// the setting right after this, so the host's comes back at once.
hold_round()
{
	if (g_Held || get_cvar_num("mp_freezetime") > FREEZE_SECONDS)
		return
	get_cvar_string("mp_freezetime", g_FreezeTime, charsmax(g_FreezeTime))
	g_Held = true
	set_cvar_num("mp_freezetime", FREEZE_SECONDS + 1)
	set_task(0.2, "restore_freeze_time", TASK_FREEZETIME)
}

public restore_freeze_time()
{
	if (!g_Held)
		return
	g_Held = false
	set_cvar_string("mp_freezetime", g_FreezeTime)
}

// Before each command of a living player, those who just came back included. The flag stops the player in the engine
// and the game. The engine clears what frozen players press, but not bots' commands. The dead keep theirs, to respawn.
public freeze_player(id, uc)
{
	if (!is_user_alive(id))
		return FMRES_IGNORED
	g_Frozen[id] = true
	set_pev(id, pev_flags, pev(id, pev_flags) | FL_FROZEN)
	set_uc(uc, UC_ForwardMove, 0.0)
	set_uc(uc, UC_SideMove, 0.0)
	set_uc(uc, UC_UpMove, 0.0)
	set_uc(uc, UC_Buttons, 0)
	set_uc(uc, UC_Impulse, 0)
	return FMRES_HANDLED
}

unfreeze_players()
{
	if (!g_FreezeHook)
		return
	unregister_forward(FM_CmdStart, g_FreezeHook)
	g_FreezeHook = 0
	for (new id = 1; id <= MaxClients; id++) {
		if (g_Frozen[id] && is_user_connected(id))
			set_pev(id, pev_flags, pev(id, pev_flags) & ~FL_FROZEN)
		g_Frozen[id] = false
	}
}

public client_disconnected(id)
{
	g_Frozen[id] = false
}

notice(id)
{
	if (g_Notice == ROT_CHANGE) {
		client_print(id, print_console, "[frag16-map] change %s", g_Next)
		return
	}
	if (g_Notice == ROT_FREEZE) {
		new left = max(1, floatround(g_ChangeAt - get_gametime(), floatround_ceil))
		client_print(id, print_chat, "[Frag16] Changing map to %s in %d second%s.", g_Next, left, left == 1 ? "" : "s")
	} else if (g_Notice == ROT_LAST)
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

// Allow reliable messages to reach players before changelevel replaces the connection.
public leave_map()
{
	g_Notice = ROT_CHANGE
	notice(0)
	set_task(float(LEAVE_SECONDS), "change_level")
}

public change_level()
{
	server_cmd("changelevel %s", g_Next)
}
