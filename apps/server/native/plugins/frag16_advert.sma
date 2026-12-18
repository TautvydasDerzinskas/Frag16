// Hangs the frag16.com picture on walls: one sprite entity at every spot stored for the map. Frag16 Server writes
// configs/frag16_advert.ini (the sprite, its size and every map's spots, see frag16_advert.inc) because a plugin
// precaches before amxx.cfg runs, so it can't read console variables. Clients take the sprite from the server's game
// files like any other, so web and desktop players see it too.
#include <amxmodx>
#include <amxmisc>
#include <fakemeta>
#include "frag16_advert.inc"

#define CLASS "frag16_advert"
#define CONFIG "frag16_advert.ini"

new g_Sprite[64], g_Width, g_Height, g_Count, g_Target
new Float:g_Spots[AD_MAX_SPOTS][AD_FIELDS]

public plugin_precache()
{
	load_config()
	if (g_Sprite[0] && file_exists(g_Sprite))
		precache_model(g_Sprite)
	else
		g_Count = 0
}

public plugin_init()
{
	register_plugin("Frag16 Server advertisement", "1.0", "Frag16 Server")
	g_Target = engfunc(EngFunc_AllocString, "info_target")
	// A new round may clear what the map made, so the pictures are checked at every one.
	register_event("HLTV", "place_ads", "a", "1=0", "2=0")
	place_ads()
}

// Reads the sprite, its size and the spots of the map being loaded.
load_config()
{
	new path[128], line[160], map[64], section[64], bool:inside
	get_configsdir(path, charsmax(path))
	format(path, charsmax(path), "%s/%s", path, CONFIG)
	get_mapname(map, charsmax(map))
	strtolower(map)
	new file = fopen(path, "rt")
	if (!file)
		return
	while (fgets(file, line, charsmax(line))) {
		trim(line)
		if (!line[0] || line[0] == ';')
			continue
		if (ad_section(line, section, charsmax(section))) {
			inside = equal(section, map)
		} else if (inside) {
			if (g_Count < AD_MAX_SPOTS && ad_parse_spot(line, g_Spots[g_Count]))
				g_Count++
		} else if (!g_Sprite[0] && !strncmp(line, "sprite ", 7)) {
			copy(g_Sprite, charsmax(g_Sprite), line[7])
			trim(g_Sprite)
		} else {
			ad_parse_size(line, g_Width, g_Height)
		}
	}
	fclose(file)
	if (g_Width < 1 || g_Height < 1)
		g_Sprite[0] = 0
}

count_ads()
{
	new ent, count
	while ((ent = engfunc(EngFunc_FindEntityByString, ent, "classname", CLASS)))
		count++
	return count
}

remove_ads()
{
	new ent
	while ((ent = engfunc(EngFunc_FindEntityByString, ent, "classname", CLASS)))
		engfunc(EngFunc_RemoveEntity, ent)
}

public place_ads()
{
	if (!g_Sprite[0] || !g_Count || count_ads() == g_Count)
		return
	remove_ads()
	// Leave room for gameplay entities on busy maps.
	if (engfunc(EngFunc_NumberOfEntities) + g_Count + 64 > global_get(glb_maxEntities))
		return
	for (new i = 0; i < g_Count; i++) {
		new ent = engfunc(EngFunc_CreateNamedEntity, g_Target)
		if (!ent)
			break
		new Float:origin[3], Float:angles[3]
		ad_origin(g_Spots[i], origin)
		angles[0] = g_Spots[i][AD_PITCH]
		angles[1] = g_Spots[i][AD_YAW]
		angles[2] = g_Spots[i][AD_ROLL]
		set_pev(ent, pev_classname, CLASS)
		engfunc(EngFunc_SetModel, ent, g_Sprite)
		engfunc(EngFunc_SetOrigin, ent, origin)
		set_pev(ent, pev_angles, angles)
		set_pev(ent, pev_movetype, MOVETYPE_NONE)
		set_pev(ent, pev_solid, SOLID_NOT)
		set_pev(ent, pev_rendermode, kRenderNormal)
		set_pev(ent, pev_scale, ad_scale(g_Spots[i][AD_WIDTH], g_Spots[i][AD_HEIGHT], g_Width, g_Height))
		set_pev(ent, pev_frame, 0.0)
	}
}
