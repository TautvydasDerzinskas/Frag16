// What the map change checks (mapchange/, mapchange_csdm/) share. Each changes to the map it runs on, the only one the
// checks' game data has, so it marks the change and stays quiet on the map after it.
#if defined _frag16_check_mapchange_included
	#endinput
#endif
#define _frag16_check_mapchange_included

#include <amxmodx>
#include <fakemeta>
#include "check.inc"
#include "check_game.inc"

#define CHANGED "frag16_map_changed"

new g_First, g_Second

// Whether this is the map after the change: the check has nothing left to do.
stock bool:map_changed()
{
	new value[4]
	get_localinfo(CHANGED, value, charsmax(value))
	return value[0] != 0
}

stock mark_change()
{
	set_localinfo(CHANGED, "1")
}

// One player a side, who count as real ones.
stock add_players()
{
	g_First = check_add_bot("Frag16 Server T")
	g_Second = check_add_bot("Frag16 Server CT")
	set_task(0.5, "join_teams")
}

public join_teams()
{
	if (g_First) check_join(g_First, "1")
	if (g_Second) check_join(g_Second, "2")
	callfunc_begin("frag16_mapchange_force", "frag16_mapchange.amxx")
	callfunc_end()
}

// As Frag16 Server sends it, with the map's time up in `seconds`.
stock schedule_change(seconds, bool:continuous)
{
	new map[32]
	get_mapname(map, charsmax(map))
	server_cmd("frag16_rotation %s %d %d", map, get_systime() + seconds, continuous)
}

stock Float:moved(id, const Float:from[3])
{
	new Float:now[3]
	pev(id, pev_origin, now)
	// Falling is not moving.
	now[2] = from[2]
	return get_distance_f(from, now)
}
