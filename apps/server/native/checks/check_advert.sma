// Frag16 Server's advertisement plugin (plugins/frag16_advert.sma): the rules in frag16_advert.inc, that the plugin loads,
// and that it hangs one sprite entity at each spot stored for the map. tests/amxx-runtime.ts writes the two spots below
// under [de_dust2], the map the checks run on, into the plugin's file.
#include <amxmodx>
#include <amxmisc>
#include <fakemeta>
#include "check.inc"
#include "frag16_advert.inc"

public plugin_init()
{
	register_plugin("Check: advertisement", "1.0", "Frag16 Server")
	check_expect("advert reads a spot line")
	check_expect("advert rejects lines that are not spots")
	check_expect("advert reads sections and the sprite size")
	check_expect("advert fits the picture in its frame")
	check_expect("advert hangs the picture in front of the wall")
	check_expect("advert plugin runs")
	check_expect("advert makes an entity for each spot of the map")
	check_expect("advert entities show the sprite at the spot's angles")
	check_expect("advert entities fit the sprite in the frame")
}

// The sprite's size in the plugin's file, which the plugin read too.
bool:read_size(&width, &height)
{
	new path[128], line[160]
	get_configsdir(path, charsmax(path))
	format(path, charsmax(path), "%s/frag16_advert.ini", path)
	new file = fopen(path, "rt")
	if (!file)
		return false
	new bool:found
	while (!found && fgets(file, line, charsmax(line))) {
		trim(line)
		found = ad_parse_size(line, width, height)
	}
	fclose(file)
	return found
}

public plugin_cfg()
{
	new Float:spot[AD_FIELDS], Float:origin[3], Float:facing[3], name[32]

	new bool:read = ad_parse_spot("-1024 512 128.5  0 90 0  256 128", spot)
	check_int("advert reads a spot line", read && spot[AD_X] == -1024.0 && spot[AD_Y] == 512.0 && spot[AD_Z] == 128.5 && spot[AD_YAW] == 90.0 && spot[AD_WIDTH] == 256.0 && spot[AD_HEIGHT] == 128.0, true)

	new bad = 0
	if (ad_parse_spot("1 2 3 0 90 0 256", spot)) bad |= 1
	if (ad_parse_spot("1 2 3 0 90 0 256 128 5", spot)) bad |= 2
	if (ad_parse_spot("1 2 3 0 90 0 256 0", spot)) bad |= 4
	if (ad_parse_spot("1 2 3 0 90 0 256 5000", spot)) bad |= 8
	if (ad_parse_spot("a 2 3 0 90 0 256 128", spot)) bad |= 16
	if (ad_parse_spot("[de_dust2]", spot)) bad |= 32
	if (ad_parse_spot("sprite sprites/frag16_ad_00000000.spr", spot)) bad |= 64
	check_int("advert rejects lines that are not spots", bad, 0)

	new width, height, sizes = 0
	if (ad_section("[De_Dust2]", name, charsmax(name)) && equal(name, "de_dust2")) sizes |= 1
	if (!ad_section("de_dust2", name, charsmax(name))) sizes |= 2
	if (ad_parse_size("size 256 128", width, height) && width == 256 && height == 128) sizes |= 4
	if (!ad_parse_size("size 0 128", width, height) && !ad_parse_size("size 256", width, height) && !ad_parse_size("sprite 1 2", width, height)) sizes |= 8
	check_int("advert reads sections and the sprite size", sizes, 15)

	// A 2:1 frame keeps a 2:1 picture whole, and a square one shrinks it to fit across.
	new fits = 0
	if (ad_scale(512.0, 256.0, 256, 128) == 2.0) fits |= 1
	if (ad_scale(128.0, 128.0, 256, 128) == 0.5) fits |= 2
	if (ad_scale(512.0, 64.0, 256, 128) == 0.5) fits |= 4
	if (ad_scale(0.0, 64.0, 256, 128) == 0.0 && ad_scale(64.0, 64.0, 0, 128) == 0.0) fits |= 8
	check_int("advert fits the picture in its frame", fits, 15)

	// Facing east (yaw 0) a picture moves along x, facing north (yaw 90) along y, and facing straight up (pitch -90) up.
	new hung = 0
	ad_parse_spot("100 200 300 0 0 0 256 128", spot)
	ad_origin(spot, origin)
	if (floatabs(origin[0] - 101.0) < 0.001 && floatabs(origin[1] - 200.0) < 0.001) hung |= 1
	ad_parse_spot("100 200 300 0 90 0 256 128", spot)
	ad_origin(spot, origin)
	if (floatabs(origin[0] - 100.0) < 0.001 && floatabs(origin[1] - 201.0) < 0.001) hung |= 2
	ad_parse_spot("100 200 300 -90 0 0 256 128", spot)
	ad_facing(spot, facing)
	ad_origin(spot, origin)
	if (floatabs(facing[2] - 1.0) < 0.001 && floatabs(origin[2] - 301.0) < 0.001) hung |= 4
	check_int("advert hangs the picture in front of the wall", hung, 7)

	new plugin = is_plugin_loaded("frag16_advert.amxx", true), status[16], unused[2]
	if (plugin < 0) {
		check_fail("advert plugin runs", "frag16_advert.amxx isn't loaded")
	} else {
		get_plugin(plugin, unused, 0, unused, 0, unused, 0, unused, 0, status, charsmax(status))
		check_string("advert plugin runs", status, "running")
	}

	// The two spots in tests/amxx-runtime.ts, in the order of the file.
	new ents[4], count
	new ent
	while (count < 4 && (ent = engfunc(EngFunc_FindEntityByString, ent, "classname", "frag16_advert")))
		ents[count++] = ent
	check_int("advert makes an entity for each spot of the map", count, 2)
	if (count != 2) {
		check_fail("advert entities show the sprite at the spot's angles", "%d entities", count)
		check_fail("advert entities fit the sprite in the frame", "%d entities", count)
		return
	}

	new Float:angles[3], model[64], shown = 0
	pev(ents[0], pev_model, model, charsmax(model))
	new bool:sprite = !strncmp(model, "sprites/frag16_ad_", 18)
	pev(ents[0], pev_origin, origin)
	pev(ents[0], pev_angles, angles)
	if (sprite && pev(ents[0], pev_rendermode) == kRenderNormal && floatabs(origin[0] - 100.0) < 0.01 && floatabs(origin[1] - 201.0) < 0.01 && floatabs(origin[2] - 300.0) < 0.01 && angles[1] == 90.0) shown |= 1
	pev(ents[1], pev_origin, origin)
	pev(ents[1], pev_angles, angles)
	if (floatabs(origin[0] + 51.0) < 0.01 && floatabs(origin[1] - 20.0) < 0.01 && floatabs(origin[2] - 64.5) < 0.01 && angles[1] == 180.0) shown |= 2
	check_int("advert entities show the sprite at the spot's angles", shown, 3)

	new Float:first, Float:second, Float:one, Float:other
	pev(ents[0], pev_scale, first)
	pev(ents[1], pev_scale, second)
	if (read_size(width, height)) {
		one = ad_scale(256.0, 128.0, width, height)
		other = ad_scale(128.0, 128.0, width, height)
		if (floatabs(first - one) < 0.001 && floatabs(second - other) < 0.001) check_pass("advert entities fit the sprite in the frame")
		else check_fail("advert entities fit the sprite in the frame", "scales %f and %f, expected %f and %f", first, second, one, other)
	} else {
		check_fail("advert entities fit the sprite in the frame", "no sprite size in the plugin's file")
	}
}
