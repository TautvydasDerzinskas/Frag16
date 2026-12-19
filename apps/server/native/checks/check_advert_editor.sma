// Frag16 Server's advertisement placement editor (plugins/frag16_advert_editor.sma): the editor's rules in
// frag16_advert.inc, and the editor itself with a fake client. tests/amxx-runtime.ts starts the server with the editor
// on and two spots saved under [de_dust2], the map the checks run on. The client stands where the Terrorists spawn,
// looks at the first wall it finds, and runs the editor's commands.
#include <amxmodx>
#include <amxmisc>
#include <fakemeta>
#include "check.inc"
#include "frag16_advert.inc"

#define SAVED 2

new g_Bot
new Float:g_Eye[3], Float:g_End[3], Float:g_Normal[3]
new g_Why[64]

public plugin_init()
{
	register_plugin("Check: advertisement editor", "1.0", "Frag16 Server")
	check_expect("advert editor rules turn a wall into a spot")
	check_expect("advert editor rules move, resize and reshape a spot")
	check_expect("advert editor rules find the spot a ray meets")
	check_expect("advert editor rules let admins edit")
	check_expect("advert editor plugin runs")
	check_expect("advert editor shows the saved spots")
	check_expect("advert editor refuses a player who is not an admin")
	check_expect("advert editor places a spot on the wall in sight")
	check_expect("advert editor saves a placed spot")
	check_expect("advert editor moves the picked spot")
	check_expect("advert editor resizes the picked spot")
	check_expect("advert editor deletes the spot in sight")
	check_expect("advert editor undoes a change")
	check_expect("advert editor picks the spot in sight and reshapes it")
	set_task(1.0, "join")
}

public plugin_cfg()
{
	rules()
	new plugin = is_plugin_loaded("frag16_advert_editor.amxx", true), status[16], unused[2]
	if (plugin < 0) {
		check_fail("advert editor plugin runs", "frag16_advert_editor.amxx isn't loaded")
	} else {
		get_plugin(plugin, unused, 0, unused, 0, unused, 0, unused, 0, status, charsmax(status))
		check_string("advert editor plugin runs", status, "running")
	}
}

bool:near(Float:a, Float:b, Float:tolerance = 0.01)
{
	return floatabs(a - b) <= tolerance
}

rules()
{
	new Float:normal[3], Float:pitch, Float:yaw, Float:spot[AD_FIELDS], Float:point[3] = {10.0, 20.0, 30.0}

	new faced = 0
	normal[0] = 1.0
	ad_face(normal, pitch, yaw)
	if (near(pitch, 0.0) && near(yaw, 0.0)) faced |= 1
	normal[0] = 0.0
	normal[1] = 1.0
	ad_face(normal, pitch, yaw)
	if (near(pitch, 0.0) && near(yaw, 90.0)) faced |= 2
	normal[1] = -1.0
	ad_face(normal, pitch, yaw)
	if (near(yaw, -90.0)) faced |= 4
	normal[1] = 0.0
	normal[2] = 1.0
	ad_face(normal, pitch, yaw)
	if (near(pitch, -90.0)) faced |= 8
	// A new spot faces the way its wall does: out along the normal, 2:1, with no roll.
	normal[2] = 0.0
	normal[0] = -1.0
	ad_new_spot(point, normal, spot)
	new Float:facing[3]
	ad_facing(spot, facing)
	if (near(facing[0], -1.0) && near(facing[1], 0.0, 0.001) && spot[AD_ROLL] == 0.0 && spot[AD_WIDTH] == 2.0 * spot[AD_HEIGHT] && spot[AD_X] == 10.0) faced |= 16
	check_int("advert editor rules turn a wall into a spot", faced, 31)

	// Facing east (yaw 0), a viewer's right is north and up is up.
	new moved = 0
	ad_parse_spot("0 0 100  0 0 0  256 128", spot)
	ad_nudge(spot, 8.0, 0.0)
	if (near(spot[AD_X], 0.0) && near(spot[AD_Y], 8.0) && near(spot[AD_Z], 100.0)) moved |= 1
	ad_nudge(spot, 0.0, -8.0)
	if (near(spot[AD_Y], 8.0) && near(spot[AD_Z], 92.0)) moved |= 2
	ad_resize(spot, 16.0, -16.0)
	if (spot[AD_WIDTH] == 272.0 && spot[AD_HEIGHT] == 112.0) moved |= 4
	ad_resize(spot, -1000.0, 10000.0)
	if (spot[AD_WIDTH] == AD_MIN_SIZE && spot[AD_HEIGHT] == float(AD_MAX_SIZE)) moved |= 8
	ad_parse_spot("0 0 100  0 0 0  240 100", spot)
	ad_shape(spot, 4, 3)
	if (near(spot[AD_HEIGHT], 180.0)) moved |= 16
	ad_shape(spot, 1, 1)
	if (near(spot[AD_HEIGHT], 240.0)) moved |= 32
	ad_shape(spot, 0, 1)
	if (near(spot[AD_HEIGHT], 240.0)) moved |= 64
	check_int("advert editor rules move, resize and reshape a spot", moved, 127)

	// A frame on the wall x = 0 facing east, 256 wide and 128 tall, centred at (0, 0, 100).
	new found = 0, Float:eye[3] = {500.0, 0.0, 100.0}, Float:dir[3] = {-1.0, 0.0, 0.0}
	ad_parse_spot("0 0 100  0 0 0  256 128", spot)
	if (near(ad_hit(spot, eye, dir), 500.0)) found |= 1
	eye[1] = 120.0
	if (near(ad_hit(spot, eye, dir), 500.0)) found |= 2
	eye[1] = 129.0
	if (ad_hit(spot, eye, dir) < 0.0) found |= 4
	eye[1] = 0.0
	eye[2] = 170.0
	if (ad_hit(spot, eye, dir) < 0.0) found |= 8
	// From behind, or looking away, a frame is not met.
	eye[2] = 100.0
	eye[0] = -500.0
	dir[0] = 1.0
	if (ad_hit(spot, eye, dir) < 0.0) found |= 16
	eye[0] = 500.0
	if (ad_hit(spot, eye, dir) < 0.0) found |= 32
	// The nearer of two frames.
	new Float:two[2][AD_FIELDS]
	ad_parse_spot("0 0 100  0 0 0  256 128", two[0])
	ad_parse_spot("200 0 100  0 0 0  256 128", two[1])
	dir[0] = -1.0
	if (ad_aimed(two, 2, eye, dir) == 1) found |= 64
	eye[2] = 900.0
	if (ad_aimed(two, 2, eye, dir) == -1) found |= 128
	check_int("advert editor rules find the spot a ray meets", found, 255)

	check_int("advert editor rules let admins edit", ad_may_edit(ADMIN_BAN | ADMIN_KICK) && !ad_may_edit(read_flags("acejuv")) && !ad_may_edit(0), true)
}

// ---- With a client ----

public join()
{
	g_Bot = engfunc(EngFunc_CreateFakeClient, "Frag16 Server editor")
	if (!g_Bot) {
		fail_all("could not create a fake client")
		return
	}
	new reject[128]
	dllfunc(DLLFunc_ClientConnect, g_Bot, "Frag16 Server editor", "127.0.0.1", reject)
	dllfunc(DLLFunc_ClientPutInServer, g_Bot)
	set_pev(g_Bot, pev_flags, pev(g_Bot, pev_flags) | FL_FAKECLIENT)
	set_user_info(g_Bot, "model", "gign")
	set_task(0.5, "joined")
}

fail_all(const why[])
{
	check_fail("advert editor shows the saved spots", why)
	check_fail("advert editor refuses a player who is not an admin", why)
	check_fail("advert editor places a spot on the wall in sight", why)
	check_fail("advert editor saves a placed spot", why)
	check_fail("advert editor moves the picked spot", why)
	check_fail("advert editor resizes the picked spot", why)
	check_fail("advert editor deletes the spot in sight", why)
	check_fail("advert editor undoes a change", why)
	check_fail("advert editor picks the spot in sight and reshapes it", why)
}

count_ads()
{
	new ent, count
	while ((ent = engfunc(EngFunc_FindEntityByString, ent, "classname", "frag16_advert")))
		count++
	return count
}

// The saved spots of this map, in the order of the file.
read_spots(Float:spots[][AD_FIELDS], max)
{
	new path[128], line[160], name[64], map[64], bool:inside, count
	get_datadir(path, charsmax(path))
	format(path, charsmax(path), "%s/frag16_advert_spots.ini", path)
	get_mapname(map, charsmax(map))
	new file = fopen(path, "rt")
	if (!file)
		return -1
	while (fgets(file, line, charsmax(line))) {
		trim(line)
		if (ad_section(line, name, charsmax(name)))
			inside = equal(name, map)
		else if (inside && count < max && ad_parse_spot(line, spots[count]))
			count++
	}
	fclose(file)
	return count
}

// Finds a spawn point to stand on: the Terrorists', then the Counter-Terrorists' and the deathmatch ones.
find_spawn()
{
	new const names[][] = {"info_player_terrorist", "info_player_start", "info_player_deathmatch"}
	for (new i = 0; i < sizeof names; i++) {
		new spawn = engfunc(EngFunc_FindEntityByString, 0, "classname", names[i])
		if (spawn)
			return spawn
	}
	return 0
}

// Stands the client at a spawn point and looks along the first direction with a wall within reach.
bool:stand()
{
	new spawn = find_spawn()
	if (!spawn) {
		copy(g_Why, charsmax(g_Why), "no spawn point on the map")
		return false
	}
	new Float:origin[3], Float:offset[3] = {0.0, 0.0, 17.0}, Float:angles[3], Float:end[3], Float:fraction
	pev(spawn, pev_origin, origin)
	engfunc(EngFunc_SetOrigin, g_Bot, origin)
	set_pev(g_Bot, pev_view_ofs, offset)
	for (new i = 0; i < 3; i++)
		g_Eye[i] = origin[i] + offset[i]
	copy(g_Why, charsmax(g_Why), "no wall within reach of the spawn")
	for (new turn = 0; turn < 16; turn++) {
		new Float:yaw = float(turn) * 22.5
		end[0] = g_Eye[0] + floatcos(yaw, degrees) * 1500.0
		end[1] = g_Eye[1] + floatsin(yaw, degrees) * 1500.0
		end[2] = g_Eye[2]
		engfunc(EngFunc_TraceLine, g_Eye, end, IGNORE_MONSTERS, g_Bot, 0)
		get_tr2(0, TR_flFraction, fraction)
		get_tr2(0, TR_vecPlaneNormal, g_Normal)
		get_tr2(0, TR_vecEndPos, g_End)
		// A wall: a flat enough surface, far enough away to hang a frame on.
		if (fraction < 1.0 && floatabs(g_Normal[2]) < 0.3 && fraction * 1500.0 > 32.0) {
			angles[1] = yaw
			set_pev(g_Bot, pev_v_angle, angles)
			set_pev(g_Bot, pev_angles, angles)
			return true
		}
	}
	return false
}

public joined()
{
	if (!stand()) {
		fail_all(g_Why)
		return
	}
	new Float:saved[AD_MAX_SPOTS][AD_FIELDS]

	check_int("advert editor shows the saved spots", count_ads() == SAVED && read_spots(saved, AD_MAX_SPOTS) == SAVED, true)

	amxclient_cmd(g_Bot, "frag16_ad_place")
	check_int("advert editor refuses a player who is not an admin", count_ads() == SAVED && read_spots(saved, AD_MAX_SPOTS) == SAVED, true)

	// An admin's place goes where the client's sights meet the wall, facing out along its normal.
	set_user_flags(g_Bot, ADMIN_BAN)
	amxclient_cmd(g_Bot, "frag16_ad_place")
	new count = read_spots(saved, AD_MAX_SPOTS), Float:facing[3], placed = 0
	if (count == SAVED + 1 && count_ads() == SAVED + 1) {
		new Float:spot[AD_FIELDS]
		ad_copy(saved[SAVED], spot)
		ad_facing(spot, facing)
		if (near(spot[AD_X], g_End[0], 0.1) && near(spot[AD_Y], g_End[1], 0.1) && near(spot[AD_Z], g_End[2], 0.1)) placed |= 1
		if (facing[0] * g_Normal[0] + facing[1] * g_Normal[1] + facing[2] * g_Normal[2] > 0.99) placed |= 2
		if (spot[AD_WIDTH] == AD_NEW_WIDTH && spot[AD_HEIGHT] == AD_NEW_HEIGHT) placed |= 4
	}
	check_int("advert editor places a spot on the wall in sight", placed, 7)
	check_int("advert editor saves a placed spot", count == SAVED + 1 && near(saved[0][AD_Y], 200.0) && near(saved[1][AD_X], -50.0), true)

	// The new spot is the picked one.
	new Float:before[AD_FIELDS], Float:expected[AD_FIELDS]
	ad_copy(saved[SAVED], before)
	ad_copy(before, expected)
	ad_nudge(expected, 8.0, 4.0)
	amxclient_cmd(g_Bot, "frag16_ad_move", "8", "4")
	read_spots(saved, AD_MAX_SPOTS)
	check_int("advert editor moves the picked spot", near(saved[SAVED][AD_X], expected[AD_X], 0.02) && near(saved[SAVED][AD_Y], expected[AD_Y], 0.02) && near(saved[SAVED][AD_Z], expected[AD_Z], 0.02), true)

	amxclient_cmd(g_Bot, "frag16_ad_size", "16", "-16")
	read_spots(saved, AD_MAX_SPOTS)
	check_int("advert editor resizes the picked spot", near(saved[SAVED][AD_WIDTH], AD_NEW_WIDTH + 16.0) && near(saved[SAVED][AD_HEIGHT], AD_NEW_HEIGHT - 16.0), true)

	// The frame is still in the client's sights, so it is the one deleted.
	amxclient_cmd(g_Bot, "frag16_ad_delete")
	count = read_spots(saved, AD_MAX_SPOTS)
	check_int("advert editor deletes the spot in sight", count == SAVED && count_ads() == SAVED, true)

	amxclient_cmd(g_Bot, "frag16_ad_undo")
	count = read_spots(saved, AD_MAX_SPOTS)
	check_int("advert editor undoes a change", count == SAVED + 1 && count_ads() == SAVED + 1 && near(saved[SAVED][AD_WIDTH], AD_NEW_WIDTH + 16.0), true)

	// An undo leaves no spot picked; the one in sight is picked and made square at its width.
	amxclient_cmd(g_Bot, "frag16_ad_pick")
	amxclient_cmd(g_Bot, "frag16_ad_shape", "1", "1")
	read_spots(saved, AD_MAX_SPOTS)
	check_int("advert editor picks the spot in sight and reshapes it", near(saved[SAVED][AD_HEIGHT], saved[SAVED][AD_WIDTH]), true)
}
