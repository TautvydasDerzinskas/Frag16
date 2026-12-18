// Add a dense centre to the game's drifting smoke. Every client already has this sprite and
// ReGameDLL checks its exact contents. Leave the stock event, sounds and bot logic intact.
#include <amxmodx>
#include <fakemeta>

#define PUFF "frag16_smoke"
#define SPRITE "sprites/gas_puff_01.spr"
#define UPDATE 71
#define PUFFS 13
#define LIMIT (8 * PUFFS)
#define GROW 0.8
#define FADE 3.0
#define LIFE 22.0

new g_Event, g_Target, g_Count

public plugin_precache()
{
	g_Event = engfunc(EngFunc_PrecacheEvent, 1, "events/createsmoke.sc")
	precache_model(SPRITE)
}

public plugin_init()
{
	register_plugin("Frag16 Server smoke", "1.0", "Frag16 Server")
	g_Target = engfunc(EngFunc_AllocString, "info_target")
	register_forward(FM_PlaybackEvent, "playback")
	register_event("HLTV", "clear_clouds", "a", "1=0", "2=0")
}

public playback(flags, invoker, event, Float:delay, const Float:origin[3], const Float:angles[3],
	Float:fp1, Float:fp2, ip1, ip2, bp1, bp2)
{
	// ReGameDLL sends one detonation (1), then a series of smaller emissions (4).
	if (event == g_Event && ip2 == 1) cloud(origin)
	return FMRES_IGNORED
}

cloud(const Float:origin[3])
{
	// Leave room for gameplay entities on busy maps. At capacity there is still stock smoke.
	if (g_Count + PUFFS > LIMIT || engfunc(EngFunc_NumberOfEntities) + PUFFS + 64 > global_get(glb_maxEntities)) return

	// Two staggered rings around a central puff cover both standing and crouched sight lines.
	new Float:point[3], Float:now = get_gametime()
	for (new i = 0; i < PUFFS; i++) {
		new Float:angle = float(i) * 30.0
		new Float:radius = !i ? 0.0 : (i % 2 ? 48.0 : 80.0)
		point[0] = origin[0] + radius * floatcos(angle, degrees)
		point[1] = origin[1] + radius * floatsin(angle, degrees)
		point[2] = origin[2] + (i % 2 ? 62.0 : 32.0)
		// Stop the centre of each puff on this side of a wall.
		engfunc(EngFunc_TraceLine, origin, point, IGNORE_MONSTERS, 0, 0)
		get_tr2(0, TR_vecEndPos, point)
		new ent = engfunc(EngFunc_CreateNamedEntity, g_Target)
		if (!ent) break
		set_pev(ent, pev_classname, PUFF)
		engfunc(EngFunc_SetModel, ent, SPRITE)
		engfunc(EngFunc_SetOrigin, ent, point)
		set_pev(ent, pev_rendermode, kRenderTransAlpha)
		set_pev(ent, pev_rendercolor, Float:{180.0, 180.0, 180.0})
		set_pev(ent, pev_renderamt, 1.0)
		set_pev(ent, pev_scale, 0.5)
		set_pev(ent, pev_frame, float(i % 2))
		set_pev(ent, pev_fuser1, now)
		g_Count++
	}
	if (g_Count && !task_exists(UPDATE)) set_task(0.1, "update_clouds", UPDATE, _, _, "b")
}

public clear_clouds()
{
	remove_task(UPDATE)
	new ent
	while ((ent = engfunc(EngFunc_FindEntityByString, ent, "classname", PUFF)))
		engfunc(EngFunc_RemoveEntity, ent)
	g_Count = 0
}

public update_clouds()
{
	new ent, Float:now = get_gametime(), Float:born
	g_Count = 0
	while ((ent = engfunc(EngFunc_FindEntityByString, ent, "classname", PUFF))) {
		pev(ent, pev_fuser1, born)
		new Float:age = now - born
		if (age >= LIFE) {
			engfunc(EngFunc_RemoveEntity, ent)
			continue
		}
		g_Count++
		if (age < GROW) {
			set_pev(ent, pev_scale, 0.5 + 3.5 * age / GROW)
			set_pev(ent, pev_renderamt, 255.0 * age / GROW)
		} else if (age > LIFE - FADE) {
			set_pev(ent, pev_renderamt, 255.0 * (LIFE - age) / FADE)
		} else if (age < GROW + 0.5) {
			set_pev(ent, pev_scale, 4.0)
			set_pev(ent, pev_renderamt, 255.0)
		}
	}
	if (!g_Count) remove_task(UPDATE)
}
