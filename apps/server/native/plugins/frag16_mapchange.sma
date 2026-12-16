#include <amxmodx>

new g_NextMap[32]
new g_Deadline
new bool:g_Due
new bool:g_FinalRound
new bool:g_RoundActive
new g_RoundTime
new g_FreezeTime

public plugin_init()
{
	register_plugin("Frag16 Map Change", "1.0", "Frag16 Server")
	register_srvcmd("frag16_mapchange_set", "set_map_change")
	register_srvcmd("frag16_mapchange_clear", "clear_map_change")
	register_srvcmd("frag16_mapchange_due", "map_change_due")
	register_logevent("round_start", 2, "1=Round_Start")
	register_logevent("round_end", 2, "1=Round_End")
	g_RoundTime = get_cvar_pointer("mp_roundtime")
	g_FreezeTime = get_cvar_pointer("mp_freezetime")
	server_print("[Frag16] Map change plugin ready")
}

public set_map_change()
{
	new map[32]
	new deadline[16]
	read_argv(1, map, charsmax(map))
	read_argv(2, deadline, charsmax(deadline))
	if (!is_map_valid(map))
	{
		server_print("[Frag16] Ignoring invalid next map: %s", map)
		return
	}

	copy(g_NextMap, charsmax(g_NextMap), map)
	g_Deadline = str_to_num(deadline)
	g_Due = false
	g_FinalRound = false
}

public clear_map_change()
{
	g_NextMap[0] = 0
	g_Deadline = 0
	g_Due = false
	g_FinalRound = false
}

public map_change_due()
{
	new map[32]
	read_argv(1, map, charsmax(map))
	if (!g_NextMap[0] || !equal(map, g_NextMap))
		return

	g_Due = true
	if (!g_RoundActive)
	{
		change_map()
		return
	}
	if (!g_FinalRound)
		announce_final_round()
}

public round_start()
{
	g_RoundActive = true
	if (!g_NextMap[0] || !g_Deadline || g_FinalRound)
		return

	new Float:round_seconds = get_pcvar_float(g_RoundTime) * 60.0 + float(get_pcvar_num(g_FreezeTime))
	if (g_Due || g_Deadline - get_systime() <= floatround(round_seconds, floatround_ceil))
		announce_final_round()
}

public round_end()
{
	g_RoundActive = false
	if (g_Due && g_FinalRound)
	{
		change_map()
		return
	}
	g_FinalRound = false
}

announce_final_round()
{
	g_FinalRound = true
	client_print(0, print_chat, "[Frag16] Last round before the map changes to %s.", g_NextMap)
}

change_map()
{
	server_print("[Frag16] Changing map to %s after the final round.", g_NextMap)
	server_cmd("changelevel %s", g_NextMap)
	server_exec()
}
