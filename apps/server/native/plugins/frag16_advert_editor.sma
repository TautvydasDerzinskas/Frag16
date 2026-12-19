// The placement editor for the advertisement plugin, for development only: Frag16 Server installs it only when it starts
// with FRAG16_ADVERT_EDITOR=1 (src/main/advert.ts), and it is never in the plugin catalog. An admin types /ad to open a
// menu that places, moves, resizes and deletes the pictures' spots on the map being played, and undoes the last change.
// Every change is saved at once to data/frag16_advert_spots.ini, a section per map in the format of native/adverts/
// spots.ini, which Frag16 Server fills from that file for maps it has no section for. scripts/advert-spots.ts merges the
// saved spots into the repo's file.
//
// Each action is also a client command (frag16_ad_place, frag16_ad_pick, frag16_ad_move, frag16_ad_size,
// frag16_ad_shape, frag16_ad_delete, frag16_ad_undo, frag16_ad_list), which the menu runs and the runtime check drives.
#include <amxmodx>
#include <amxmisc>
#include <fakemeta>
#include "frag16_advert.inc"

#define CLASS "frag16_advert"
#define CONFIG "frag16_advert.ini"
#define DATA "frag16_advert_spots.ini"
// The longest distance a spot can be placed from, and how many changes can be undone.
#define REACH 1500.0
#define UNDO_LEVELS 12
#define MOVE_STEP 8.0
#define SIZE_STEP 16.0

new g_Sprite[64], g_Width, g_Height, g_Target
new g_Map[64]
new g_Count, g_Current = -1
new Float:g_Spots[AD_MAX_SPOTS][AD_FIELDS]
new Float:g_Undo[UNDO_LEVELS][AD_MAX_SPOTS][AD_FIELDS]
new g_UndoCount[UNDO_LEVELS], g_UndoDepth

public plugin_init()
{
	register_plugin("Frag16 Server advertisement editor", "1.0", "Frag16 Server")
	// The runtime plugin leaves the pictures to this one when it finds this variable.
	register_cvar("frag16_advert_editor", "1", FCVAR_SPONLY)
	g_Target = engfunc(EngFunc_AllocString, "info_target")
	get_mapname(g_Map, charsmax(g_Map))
	strtolower(g_Map)
	register_clcmd("say /ad", "cmd_menu")
	register_clcmd("say_team /ad", "cmd_menu")
	register_clcmd("frag16_ad", "cmd_menu")
	register_clcmd("frag16_ad_place", "cmd_place")
	register_clcmd("frag16_ad_pick", "cmd_pick")
	register_clcmd("frag16_ad_move", "cmd_move")
	register_clcmd("frag16_ad_size", "cmd_size")
	register_clcmd("frag16_ad_shape", "cmd_shape")
	register_clcmd("frag16_ad_delete", "cmd_delete")
	register_clcmd("frag16_ad_undo", "cmd_undo")
	register_clcmd("frag16_ad_list", "cmd_list")
	register_event("HLTV", "show_ads", "a", "1=0", "2=0")
	load_sprite()
	load_spots()
}

// The runtime plugin's pictures are replaced by this plugin's, once every plugin has started.
public plugin_cfg()
{
	show_ads()
}

// ---- Files ----

data_path(path[], len, const name[])
{
	get_datadir(path, len)
	format(path, len, "%s/%s", path, name)
}

// The sprite and its size in the plugin's file, which Frag16 Server writes before the server starts.
load_sprite()
{
	new path[128], line[160]
	get_configsdir(path, charsmax(path))
	format(path, charsmax(path), "%s/%s", path, CONFIG)
	new file = fopen(path, "rt")
	if (!file)
		return
	while (fgets(file, line, charsmax(line))) {
		trim(line)
		if (line[0] == '[')
			break
		if (!g_Sprite[0] && !strncmp(line, "sprite ", 7)) {
			copy(g_Sprite, charsmax(g_Sprite), line[7])
			trim(g_Sprite)
		} else {
			ad_parse_size(line, g_Width, g_Height)
		}
	}
	fclose(file)
}

// The map's spots in the saved file.
load_spots()
{
	new path[128], line[160], name[64], bool:inside
	data_path(path, charsmax(path), DATA)
	g_Count = 0
	new file = fopen(path, "rt")
	if (!file)
		return
	while (fgets(file, line, charsmax(line))) {
		trim(line)
		if (!line[0] || line[0] == ';')
			continue
		if (ad_section(line, name, charsmax(name)))
			inside = equal(name, g_Map)
		else if (inside && g_Count < AD_MAX_SPOTS && ad_parse_spot(line, g_Spots[g_Count]))
			g_Count++
	}
	fclose(file)
}

// Writes the map's section into the saved file, keeping every other map's. An empty section stays, so that a map whose
// spots were all deleted is not filled in from the repo's file again.
bool:save_spots()
{
	new path[128], temp[136], line[160], name[64], bool:skip
	data_path(path, charsmax(path), DATA)
	formatex(temp, charsmax(temp), "%s.tmp", path)
	new out = fopen(temp, "wt")
	if (!out)
		return false
	new file = fopen(path, "rt")
	if (file) {
		while (fgets(file, line, charsmax(line))) {
			copy(name, charsmax(name), line)
			trim(name)
			new section[64]
			if (ad_section(name, section, charsmax(section)))
				skip = equal(section, g_Map)
			if (skip)
				continue
			fputs(out, line)
			if (line[strlen(line) - 1] != '^n')
				fputs(out, "^n")
		}
		fclose(file)
	}
	fprintf(out, "[%s]^n", g_Map)
	for (new i = 0; i < g_Count; i++) {
		ad_spot_text(g_Spots[i], line, charsmax(line))
		fprintf(out, "%s^n", line)
	}
	fclose(out)
	delete_file(path)
	return bool:rename_file(temp, path, 1)
}

// ---- The pictures ----

public show_ads()
{
	new ent
	while ((ent = engfunc(EngFunc_FindEntityByString, ent, "classname", CLASS)))
		engfunc(EngFunc_RemoveEntity, ent)
	if (!g_Sprite[0] || g_Width < 1 || g_Height < 1)
		return
	for (new i = 0; i < g_Count; i++) {
		ent = ad_spawn(g_Target, g_Spots[i], g_Sprite, g_Width, g_Height)
		// The spot being edited pulses.
		if (ent && i == g_Current)
			set_pev(ent, pev_renderfx, kRenderFxPulseFast)
	}
}

// ---- Changes and undo ----

// Remembers the spots before a change.
change_begin()
{
	if (g_UndoDepth == UNDO_LEVELS) {
		for (new level = 1; level < UNDO_LEVELS; level++) {
			g_UndoCount[level - 1] = g_UndoCount[level]
			for (new i = 0; i < g_UndoCount[level]; i++)
				ad_copy(g_Undo[level][i], g_Undo[level - 1][i])
		}
		g_UndoDepth--
	}
	g_UndoCount[g_UndoDepth] = g_Count
	for (new i = 0; i < g_Count; i++)
		ad_copy(g_Spots[i], g_Undo[g_UndoDepth][i])
	g_UndoDepth++
}

// Saves and shows the spots after a change.
change_end(id)
{
	if (!save_spots())
		client_print(id, print_chat, "[Frag16] Could not save the spots.")
	show_ads()
}

bool:allowed(id)
{
	if (ad_may_edit(get_user_flags(id)))
		return true
	client_print(id, print_chat, "[Frag16] Only admins can place pictures.")
	return false
}

// Where the player is looking from and along.
eye_ray(id, Float:eye[3], Float:dir[3])
{
	new Float:offset[3], Float:angles[3]
	pev(id, pev_origin, eye)
	pev(id, pev_view_ofs, offset)
	for (new i = 0; i < 3; i++)
		eye[i] += offset[i]
	pev(id, pev_v_angle, angles)
	engfunc(EngFunc_MakeVectors, angles)
	global_get(glb_v_forward, dir)
}

bool:current_spot(id)
{
	if (g_Current >= 0 && g_Current < g_Count)
		return true
	client_print(id, print_chat, "[Frag16] Place or pick a spot first.")
	return false
}

// ---- Commands ----

public cmd_place(id)
{
	if (!allowed(id))
		return PLUGIN_HANDLED
	if (g_Count >= AD_MAX_SPOTS) {
		client_print(id, print_chat, "[Frag16] This map has the most spots (%d).", AD_MAX_SPOTS)
		return PLUGIN_HANDLED
	}
	new Float:eye[3], Float:dir[3], Float:end[3], Float:normal[3], Float:fraction
	eye_ray(id, eye, dir)
	for (new i = 0; i < 3; i++)
		end[i] = eye[i] + dir[i] * REACH
	engfunc(EngFunc_TraceLine, eye, end, IGNORE_MONSTERS, id, 0)
	get_tr2(0, TR_flFraction, fraction)
	if (fraction >= 1.0) {
		client_print(id, print_chat, "[Frag16] No wall in reach. Look at one.")
		return PLUGIN_HANDLED
	}
	get_tr2(0, TR_vecEndPos, end)
	get_tr2(0, TR_vecPlaneNormal, normal)
	change_begin()
	ad_new_spot(end, normal, g_Spots[g_Count])
	g_Current = g_Count++
	change_end(id)
	client_print(id, print_chat, "[Frag16] Placed spot %d of %d.", g_Current + 1, g_Count)
	return PLUGIN_HANDLED
}

// Picks the spot in the player's sights to move and resize.
public cmd_pick(id)
{
	if (!allowed(id))
		return PLUGIN_HANDLED
	new Float:eye[3], Float:dir[3]
	eye_ray(id, eye, dir)
	new found = ad_aimed(g_Spots, g_Count, eye, dir)
	if (found < 0) {
		client_print(id, print_chat, "[Frag16] No spot there. Look at a picture.")
		return PLUGIN_HANDLED
	}
	g_Current = found
	show_ads()
	client_print(id, print_chat, "[Frag16] Picked spot %d of %d.", found + 1, g_Count)
	return PLUGIN_HANDLED
}

// frag16_ad_move <right> <up>: as a viewer in front of the picture sees them, in game units.
public cmd_move(id)
{
	if (!allowed(id) || !current_spot(id))
		return PLUGIN_HANDLED
	new right[16], up[16]
	read_argv(1, right, charsmax(right))
	read_argv(2, up, charsmax(up))
	change_begin()
	ad_nudge(g_Spots[g_Current], str_to_float(right), str_to_float(up))
	change_end(id)
	return PLUGIN_HANDLED
}

// frag16_ad_size <wider> <taller>: in game units, about the centre.
public cmd_size(id)
{
	if (!allowed(id) || !current_spot(id))
		return PLUGIN_HANDLED
	new wider[16], taller[16]
	read_argv(1, wider, charsmax(wider))
	read_argv(2, taller, charsmax(taller))
	change_begin()
	ad_resize(g_Spots[g_Current], str_to_float(wider), str_to_float(taller))
	change_end(id)
	return PLUGIN_HANDLED
}

// frag16_ad_shape <across> <down>: 2 1, 4 3 or 1 1, at the picked spot's width.
public cmd_shape(id)
{
	if (!allowed(id) || !current_spot(id))
		return PLUGIN_HANDLED
	new across[8], down[8]
	read_argv(1, across, charsmax(across))
	read_argv(2, down, charsmax(down))
	change_begin()
	ad_shape(g_Spots[g_Current], str_to_num(across), str_to_num(down))
	change_end(id)
	return PLUGIN_HANDLED
}

// Deletes the spot in the player's sights.
public cmd_delete(id)
{
	if (!allowed(id))
		return PLUGIN_HANDLED
	new Float:eye[3], Float:dir[3]
	eye_ray(id, eye, dir)
	new found = ad_aimed(g_Spots, g_Count, eye, dir)
	if (found < 0) {
		client_print(id, print_chat, "[Frag16] No spot there. Look at a picture.")
		return PLUGIN_HANDLED
	}
	change_begin()
	for (new i = found; i < g_Count - 1; i++)
		ad_copy(g_Spots[i + 1], g_Spots[i])
	g_Count--
	if (g_Current == found)
		g_Current = -1
	else if (g_Current > found)
		g_Current--
	change_end(id)
	client_print(id, print_chat, "[Frag16] Deleted a spot. %d left on this map.", g_Count)
	return PLUGIN_HANDLED
}

public cmd_undo(id)
{
	if (!allowed(id))
		return PLUGIN_HANDLED
	if (!g_UndoDepth) {
		client_print(id, print_chat, "[Frag16] Nothing to undo.")
		return PLUGIN_HANDLED
	}
	g_UndoDepth--
	g_Count = g_UndoCount[g_UndoDepth]
	for (new i = 0; i < g_Count; i++)
		ad_copy(g_Undo[g_UndoDepth][i], g_Spots[i])
	g_Current = -1
	change_end(id)
	client_print(id, print_chat, "[Frag16] Undone. %d spots on this map.", g_Count)
	return PLUGIN_HANDLED
}

public cmd_list(id)
{
	if (!allowed(id))
		return PLUGIN_HANDLED
	new line[128]
	console_print(id, "[Frag16] %d spots on %s:", g_Count, g_Map)
	for (new i = 0; i < g_Count; i++) {
		ad_spot_text(g_Spots[i], line, charsmax(line))
		console_print(id, "%s%d: %s", i == g_Current ? "> " : "  ", i + 1, line)
	}
	return PLUGIN_HANDLED
}

// ---- Menus ----

public cmd_menu(id)
{
	if (allowed(id))
		show_main(id)
	return PLUGIN_HANDLED
}

show_main(id)
{
	new title[64]
	formatex(title, charsmax(title), "Advert spots on %s^n%d spots, %s", g_Map, g_Count, g_Current >= 0 ? "one picked" : "none picked")
	new menu = menu_create(title, "on_main")
	menu_additem(menu, "Place on the wall I look at")
	menu_additem(menu, "Pick the spot I look at")
	menu_additem(menu, "Move the picked spot")
	menu_additem(menu, "Resize the picked spot")
	menu_additem(menu, "Delete the spot I look at")
	menu_additem(menu, "Undo")
	menu_additem(menu, "List the spots in the console")
	menu_display(id, menu)
}

public on_main(id, menu, item)
{
	menu_destroy(menu)
	if (item == MENU_EXIT || !allowed(id))
		return PLUGIN_HANDLED
	switch (item) {
		case 0: cmd_place(id)
		case 1: cmd_pick(id)
		case 2: {
			show_move(id)
			return PLUGIN_HANDLED
		}
		case 3: {
			show_size(id)
			return PLUGIN_HANDLED
		}
		case 4: cmd_delete(id)
		case 5: cmd_undo(id)
		case 6: cmd_list(id)
	}
	show_main(id)
	return PLUGIN_HANDLED
}

show_move(id)
{
	new menu = menu_create("Move the picked spot (8 units)", "on_move")
	menu_additem(menu, "Left")
	menu_additem(menu, "Right")
	menu_additem(menu, "Up")
	menu_additem(menu, "Down")
	menu_additem(menu, "Back")
	menu_display(id, menu)
}

public on_move(id, menu, item)
{
	menu_destroy(menu)
	if (item == MENU_EXIT || !allowed(id))
		return PLUGIN_HANDLED
	if (item == 4) {
		show_main(id)
		return PLUGIN_HANDLED
	}
	if (current_spot(id)) {
		change_begin()
		ad_nudge(g_Spots[g_Current], item == 0 ? -MOVE_STEP : item == 1 ? MOVE_STEP : 0.0, item == 2 ? MOVE_STEP : item == 3 ? -MOVE_STEP : 0.0)
		change_end(id)
	}
	show_move(id)
	return PLUGIN_HANDLED
}

show_size(id)
{
	new menu = menu_create("Resize the picked spot (16 units)", "on_size")
	menu_additem(menu, "Wider")
	menu_additem(menu, "Narrower")
	menu_additem(menu, "Taller")
	menu_additem(menu, "Shorter")
	menu_additem(menu, "Shape 2:1")
	menu_additem(menu, "Shape 4:3")
	menu_additem(menu, "Shape 1:1")
	menu_additem(menu, "Back")
	menu_display(id, menu)
}

public on_size(id, menu, item)
{
	menu_destroy(menu)
	if (item == MENU_EXIT || !allowed(id))
		return PLUGIN_HANDLED
	if (item == 7) {
		show_main(id)
		return PLUGIN_HANDLED
	}
	if (current_spot(id)) {
		change_begin()
		switch (item) {
			case 0: ad_resize(g_Spots[g_Current], SIZE_STEP, 0.0)
			case 1: ad_resize(g_Spots[g_Current], -SIZE_STEP, 0.0)
			case 2: ad_resize(g_Spots[g_Current], 0.0, SIZE_STEP)
			case 3: ad_resize(g_Spots[g_Current], 0.0, -SIZE_STEP)
			case 4: ad_shape(g_Spots[g_Current], 2, 1)
			case 5: ad_shape(g_Spots[g_Current], 4, 3)
			case 6: ad_shape(g_Spots[g_Current], 1, 1)
		}
		change_end(id)
	}
	show_size(id)
	return PLUGIN_HANDLED
}
