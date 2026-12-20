// The first round on a map, in Classic and War3FT. ReGameDLL normally restarts ("Game Commencing") as soon as
// both teams have players. Give the first human a full round of warmup instead, even on an old, empty map, shown
// in the round timer as the time left until the restart. The host's frag16_warmup switch turns it off.
#include <amxmodx>
#include "frag16_hud.inc"

#define SLOT_WARMUP 138
#define TASK_CLOCK 1

new g_Status, g_RoundTime, g_Active, g_Enabled, Float:g_End, bool:g_Restarting, bool:g_Forced
new g_Infinite[32], g_Respawn[16], g_Join[16], g_C4[16]

public plugin_init()
{
	register_plugin("Frag16 warmup", "1.0", "Frag16 Server")
	g_Status = get_user_msgid("StatusValue")
	g_RoundTime = get_user_msgid("RoundTime")
	g_Active = create_cvar("frag16_warming_up", "0")
	// Written to amxx.cfg by the server, which may run after this plugin starts: tick() reads it.
	g_Enabled = create_cvar("frag16_warmup", "1")
	register_event("HLTV", "new_round", "a", "1=0", "2=0")
}

public plugin_cfg()
{
	get_cvar_string("mp_round_infinite", g_Infinite, charsmax(g_Infinite))
	get_cvar_string("mp_forcerespawn", g_Respawn, charsmax(g_Respawn))
	get_cvar_string("mp_roundrespawn_time", g_Join, charsmax(g_Join))
	get_cvar_string("mp_give_player_c4", g_C4, charsmax(g_C4))
	set_cvar_string("mp_round_infinite", "1")
	set_cvar_num("mp_forcerespawn", 1)
	set_cvar_num("mp_roundrespawn_time", -1)
	set_cvar_num("mp_give_player_c4", 0)
	set_task(1.0, "tick", TASK_CLOCK, _, _, "b")
}

// Entry point for the runtime checks, which have no human player: warmup starts on the next tick.
public frag16_warmup_start()
{
	g_Forced = true
}

// The host turned warmup off: the game starts as it does without this plugin.
stand_down()
{
	remove_task(TASK_CLOCK)
	restore_rules()
	set_cvar_string("mp_round_infinite", g_Infinite)
}

restore_rules()
{
	set_cvar_string("mp_forcerespawn", g_Respawn)
	set_cvar_string("mp_roundrespawn_time", g_Join)
	set_cvar_string("mp_give_player_c4", g_C4)
}

public plugin_end()
{
	// Cvars survive changelevel, including a manual change during practice.
	if (task_exists(TASK_CLOCK)) restore_rules()
	set_cvar_string("mp_round_infinite", g_Infinite)
	set_pcvar_num(g_Active, 0)
}

public tick()
{
	new bool:enabled = get_pcvar_num(g_Enabled) != 0
	if (!g_End) {
		if (!enabled) {
			stand_down()
			return
		}
		new players[MAX_PLAYERS], count
		get_players(players, count, "ach")
		if (!count && !g_Forced) return
		g_End = get_gametime() + get_cvar_float("mp_roundtime") * 60.0
		set_pcvar_num(g_Active, 1)
		new total = floatround(g_End - get_gametime())
		client_print(0, print_chat, "[Frag16] Warmup: the match starts in %d:%02d", total / 60, total % 60)
	}
	// Resending the actual clock also catches late joiners and spectators. Turning warmup off ends it at once.
	new remaining = enabled ? max(0, floatround(g_End - get_gametime())) : 0
	show_clock(remaining)
	if (remaining > 0) return
	remove_task(TASK_CLOCK)
	g_Restarting = true
	restore_rules()
	set_cvar_num("sv_restart", 1)
}

public new_round()
{
	if (!g_Restarting) return
	g_Restarting = false
	// sv_restart resets the match but leaves NeededPlayersCheck armed. Flag b
	// disables just that second restart. Objectives, kills and timeouts are live.
	set_cvar_string("mp_round_infinite", "b")
	set_pcvar_num(g_Active, 0)
	show_clock(-1)
}

// The web client draws "Warmup" and the seconds itself (slot 138). Every other client gets them as the game's own round
// time, which its timer counts down. -1 clears the web client's warmup clock; the game sets the others' at the next round.
show_clock(seconds)
{
	for (new id = 1; id <= MaxClients; id++) {
		if (!is_user_connected(id) || is_user_bot(id) || is_user_hltv(id)) continue
		if (frag16_web_hud(id)) {
			frag16_send_slot(id, g_Status, SLOT_WARMUP, seconds)
		} else if (seconds >= 0) {
			message_begin(MSG_ONE_UNRELIABLE, g_RoundTime, _, id)
			write_short(seconds)
			message_end()
		}
	}
}
