// Free for all's spawns, shared by frag16_csdm.sma, frag16_gungame.sma and the runtime check of the choice
// (checks/check_csdm.sma). The game library's free for all (mp_freeforall) makes everyone an enemy, but still brings each
// player back at their own team's spawns, beside the enemies who came back there too. Its random spawns
// (mp_randomspawn) need navigation files the maps don't have. So while free for all is on, a player who spawns is moved
// to a spawn of either team, away from everyone else.
#if defined _frag16_spawns_included
	#endinput
#endif
#define _frag16_spawns_included

#include <amxmodx>
#include <fakemeta>

// How far a spawn must be from every other player to be clear.
#define SPAWN_CLEAR 400.0
// The most spawns a map has that are counted.
#define SPAWN_MAX 128
// Further than any distance on a map: a spawn's room with no one else alive.
#define SPAWN_EMPTY 99999.0

// The map's spawns of both teams, read at the first spawn. -1 until then.
stock Float:g_SpawnOrigins[SPAWN_MAX][3]
stock Float:g_SpawnAngles[SPAWN_MAX][3]
stock g_SpawnCount = -1

// A spot's room: how far it is from the nearest of `count` players, SPAWN_EMPTY with none.
stock Float:spawn_room(const Float:spot[3], const Float:players[][3], count)
{
	new Float:nearest = SPAWN_EMPTY
	for (new i = 0; i < count; i++) {
		new Float:distance = get_distance_f(spot, players[i])
		if (distance < nearest) nearest = distance
	}
	return nearest
}

// The spot a player should spawn at: from spot `start` on, the first no player is within SPAWN_CLEAR of, or with none
// clear, the one with the most room. -1 with no spots.
stock spawn_pick(const Float:spots[][3], count, const Float:players[][3], playerCount, start)
{
	new best = -1, Float:most = -1.0
	for (new i = 0; i < count; i++) {
		new spot = (start + i) % count
		new Float:room = spawn_room(spots[spot], players, playerCount)
		if (room >= SPAWN_CLEAR) return spot
		if (room > most) {
			best = spot
			most = room
		}
	}
	return best
}

// Reads the map's spawns of both teams, leaving out those at the map's origin, as the game does.
stock spawn_load()
{
	new const classes[][] = { "info_player_start", "info_player_deathmatch" }
	g_SpawnCount = 0
	for (new c = 0; c < sizeof(classes); c++) {
		new entity = 0
		while (g_SpawnCount < SPAWN_MAX && (entity = engfunc(EngFunc_FindEntityByString, entity, "classname", classes[c]))) {
			pev(entity, pev_origin, g_SpawnOrigins[g_SpawnCount])
			if (!g_SpawnOrigins[g_SpawnCount][0] && !g_SpawnOrigins[g_SpawnCount][1] && !g_SpawnOrigins[g_SpawnCount][2])
				continue
			pev(entity, pev_angles, g_SpawnAngles[g_SpawnCount])
			g_SpawnCount++
		}
	}
}

// While free for all is on, moves a player who has just spawned to a clear spawn of either team, at random, or else to
// the one with the most room if that has more than where the game put them.
stock spawn_apart(id)
{
	if (!get_cvar_num("mp_freeforall")) return
	if (g_SpawnCount < 0) spawn_load()
	if (g_SpawnCount < 1) return
	new Float:players[MAX_PLAYERS][3], count = 0
	for (new other = 1; other <= MaxClients; other++) {
		if (other != id && is_user_alive(other)) pev(other, pev_origin, players[count++])
	}
	new spot = spawn_pick(g_SpawnOrigins, g_SpawnCount, players, count, random(g_SpawnCount))
	if (spot < 0) return
	new Float:here[3]
	pev(id, pev_origin, here)
	new Float:room = spawn_room(g_SpawnOrigins[spot], players, count)
	if (room < SPAWN_CLEAR && room <= spawn_room(here, players, count)) return
	// As the game places a player on a spawn: a unit above it, facing its way, still.
	new Float:origin[3]
	origin[0] = g_SpawnOrigins[spot][0]
	origin[1] = g_SpawnOrigins[spot][1]
	origin[2] = g_SpawnOrigins[spot][2] + 1.0
	engfunc(EngFunc_SetOrigin, id, origin)
	set_pev(id, pev_angles, g_SpawnAngles[spot])
	set_pev(id, pev_v_angle, g_SpawnAngles[spot])
	set_pev(id, pev_punchangle, Float:{ 0.0, 0.0, 0.0 })
	set_pev(id, pev_velocity, Float:{ 0.0, 0.0, 0.0 })
	set_pev(id, pev_fixangle, 1)
}
