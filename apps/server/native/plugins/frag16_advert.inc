// The advertisement plugin's rules (frag16_advert.sma) and the placement editor's (frag16_advert_editor.sma), as pure
// functions their runtime checks (checks/check_advert.sma, checks/check_advert_editor.sma) test too. They read the lines of configs/frag16_advert.ini, which Frag16 Server writes (src/main/advert.ts):
//
//   sprite sprites/frag16_ad_1a2b3c4d.spr
//   size 256 128
//   [de_dust2]
//   -1024 512 128.5  0 90 0  256 128
//
// A spot line is `x y z  pitch yaw roll  width height`, the same as in native/adverts/spots.ini.
#if defined _frag16_advert_included
	#endinput
#endif
#define _frag16_advert_included

// The fields of a spot: the centre of its frame on the wall, the angles it faces out along, and its size in game units.
#define AD_X 0
#define AD_Y 1
#define AD_Z 2
#define AD_PITCH 3
#define AD_YAW 4
#define AD_ROLL 5
#define AD_WIDTH 6
#define AD_HEIGHT 7
#define AD_FIELDS 8

// How far in front of the wall a picture hangs, in game units: enough that it never flickers with the wall.
#define AD_OFFSET 1.0
// The smallest frame the editor makes, and the size of a new one, in game units (2:1, like the placeholder).
#define AD_MIN_SIZE 16.0
#define AD_NEW_WIDTH 256.0
#define AD_NEW_HEIGHT 128.0
// The most spots one map has, and the largest frame and sprite a spot can have, in game units and pixels.
#define AD_MAX_SPOTS 128
#define AD_MAX_SIZE 4096

// Reads a spot line. False for anything else: a section, a setting, or numbers that can't be placed.
stock bool:ad_parse_spot(const line[], Float:spot[AD_FIELDS])
{
	// A ninth word is read too, so a line with more than the eight numbers is refused, not cut short.
	new word[AD_FIELDS + 1][24]
	if (parse(line, word[0], 23, word[1], 23, word[2], 23, word[3], 23, word[4], 23, word[5], 23, word[6], 23, word[7], 23, word[8], 23) != AD_FIELDS)
		return false
	for (new i = 0; i < AD_FIELDS; i++) {
		// Only plain numbers: str_to_float reads a word that starts with a letter as 0.
		new c = word[i][0]
		if (!(c == '-' || c == '+' || c == '.' || (c >= '0' && c <= '9')))
			return false
		spot[i] = str_to_float(word[i])
	}
	return spot[AD_WIDTH] >= 1.0 && spot[AD_WIDTH] <= float(AD_MAX_SIZE) && spot[AD_HEIGHT] >= 1.0 && spot[AD_HEIGHT] <= float(AD_MAX_SIZE)
}

// The name in a `[name]` line, in lower case. False when the line isn't a section.
stock bool:ad_section(const line[], name[], len)
{
	new last = strlen(line) - 1
	if (last < 1 || line[0] != '[' || line[last] != ']')
		return false
	copy(name, min(len, last - 1), line[1])
	trim(name)
	strtolower(name)
	return true
}

// The sprite's size in a `size width height` line, in pixels. False for any other line or a size the engine won't draw.
stock bool:ad_parse_size(const line[], &width, &height)
{
	new key[8], first[12], second[12]
	if (parse(line, key, charsmax(key), first, charsmax(first), second, charsmax(second)) != 3 || !equal(key, "size"))
		return false
	width = str_to_num(first)
	height = str_to_num(second)
	return width >= 1 && width <= AD_MAX_SIZE && height >= 1 && height <= AD_MAX_SIZE
}

// The scale that fits a sprite of `pixelWidth` x `pixelHeight` pixels in a frame of `width` x `height` game units without
// stretching it: the smaller of the two ratios. A sprite is drawn one game unit to the pixel at scale 1. 0 when either
// size can't be used.
stock Float:ad_scale(Float:width, Float:height, pixelWidth, pixelHeight)
{
	if (width <= 0.0 || height <= 0.0 || pixelWidth < 1 || pixelHeight < 1)
		return 0.0
	new Float:across = width / float(pixelWidth), Float:down = height / float(pixelHeight)
	return across < down ? across : down
}

// The way a picture faces, as a unit vector: what the engine's AngleVectors makes of pitch and yaw (roll turns the picture
// about this vector, so it doesn't change it).
stock ad_facing(const Float:spot[AD_FIELDS], Float:facing[3])
{
	new Float:cp = floatcos(spot[AD_PITCH], degrees), Float:sp = floatsin(spot[AD_PITCH], degrees)
	facing[0] = cp * floatcos(spot[AD_YAW], degrees)
	facing[1] = cp * floatsin(spot[AD_YAW], degrees)
	facing[2] = -sp
}

// Where a spot's entity goes: AD_OFFSET in front of the wall point, along the way the picture faces.
stock ad_origin(const Float:spot[AD_FIELDS], Float:origin[3])
{
	new Float:facing[3]
	ad_facing(spot, facing)
	for (new i = 0; i < 3; i++)
		origin[i] = spot[i] + facing[i] * AD_OFFSET
}

// ---- Placement editor ----

// The picture's right and up along the wall, as a viewer in front of it sees them (roll is not used: the editor makes
// spots with none). Facing east a viewer looks west, and their right is north.
stock ad_axes(const Float:spot[AD_FIELDS], Float:right[3], Float:up[3])
{
	new Float:facing[3]
	ad_facing(spot, facing)
	right[0] = -floatsin(spot[AD_YAW], degrees)
	right[1] = floatcos(spot[AD_YAW], degrees)
	right[2] = 0.0
	up[0] = facing[1] * right[2] - facing[2] * right[1]
	up[1] = facing[2] * right[0] - facing[0] * right[2]
	up[2] = facing[0] * right[1] - facing[1] * right[0]
}

// The pitch and yaw that make a picture face out along a surface's unit normal (the reverse of ad_facing).
stock ad_face(const Float:normal[3], &Float:pitch, &Float:yaw)
{
	new Float:z = normal[2]
	if (z > 1.0) z = 1.0
	if (z < -1.0) z = -1.0
	pitch = -floatasin(z, degrees)
	new Float:flat = floatsqroot(normal[0] * normal[0] + normal[1] * normal[1])
	if (flat < 0.0001) {
		// Straight up or down: any yaw is right.
		yaw = 0.0
		return
	}
	new Float:cosine = normal[0] / flat
	if (cosine > 1.0) cosine = 1.0
	if (cosine < -1.0) cosine = -1.0
	yaw = floatacos(cosine, degrees)
	if (normal[1] < 0.0)
		yaw = -yaw
}

// Sets a new spot: its frame centred on a wall point, facing out along the wall's normal, 2:1 and unrolled.
stock ad_new_spot(const Float:point[3], const Float:normal[3], Float:spot[AD_FIELDS])
{
	for (new i = 0; i < 3; i++)
		spot[i] = point[i]
	ad_face(normal, spot[AD_PITCH], spot[AD_YAW])
	spot[AD_ROLL] = 0.0
	spot[AD_WIDTH] = AD_NEW_WIDTH
	spot[AD_HEIGHT] = AD_NEW_HEIGHT
}

// Moves a spot along its wall, `right` and `up` game units as a viewer in front of it sees them.
stock ad_nudge(Float:spot[AD_FIELDS], Float:right, Float:up)
{
	new Float:r[3], Float:u[3]
	ad_axes(spot, r, u)
	for (new i = 0; i < 3; i++)
		spot[i] += r[i] * right + u[i] * up
}

stock Float:ad_clamp_size(Float:size)
{
	if (size < AD_MIN_SIZE) return AD_MIN_SIZE
	if (size > float(AD_MAX_SIZE)) return float(AD_MAX_SIZE)
	return size
}

// Grows or shrinks a frame about its centre, within the sizes a spot can have.
stock ad_resize(Float:spot[AD_FIELDS], Float:wider, Float:taller)
{
	spot[AD_WIDTH] = ad_clamp_size(spot[AD_WIDTH] + wider)
	spot[AD_HEIGHT] = ad_clamp_size(spot[AD_HEIGHT] + taller)
}

// Gives a frame the shape `across`:`down` (2:1) at its current width.
stock ad_shape(Float:spot[AD_FIELDS], across, down)
{
	if (across < 1 || down < 1)
		return
	spot[AD_HEIGHT] = ad_clamp_size(spot[AD_WIDTH] * float(down) / float(across))
}

// How far along a ray (from `eye` along the unit vector `dir`) it meets a spot's frame from the front: -1.0 when it
// doesn't, which is also the case for a frame seen from behind.
stock Float:ad_hit(const Float:spot[AD_FIELDS], const Float:eye[3], const Float:dir[3])
{
	new Float:facing[3], Float:right[3], Float:up[3], Float:toward, Float:away, Float:reach, Float:across, Float:down
	ad_facing(spot, facing)
	ad_axes(spot, right, up)
	for (new i = 0; i < 3; i++) {
		toward += dir[i] * facing[i]
		away += (spot[i] - eye[i]) * facing[i]
	}
	if (toward > -0.0001)
		return -1.0
	reach = away / toward
	if (reach < 0.0)
		return -1.0
	for (new i = 0; i < 3; i++) {
		new Float:offset = eye[i] + dir[i] * reach - spot[i]
		across += offset * right[i]
		down += offset * up[i]
	}
	if (floatabs(across) > spot[AD_WIDTH] / 2.0 || floatabs(down) > spot[AD_HEIGHT] / 2.0)
		return -1.0
	return reach
}

// The nearest spot a ray meets, or -1.
stock ad_aimed(const Float:spots[][AD_FIELDS], count, const Float:eye[3], const Float:dir[3])
{
	new found = -1, Float:best = 100000.0
	for (new i = 0; i < count; i++) {
		new Float:reach = ad_hit(spots[i], eye, dir)
		if (reach >= 0.0 && reach < best) {
			best = reach
			found = i
		}
	}
	return found
}

// Who may use the editor: admins and owners (Frag16's admin plugin gives them the ban flag), not moderators.
stock bool:ad_may_edit(flags)
{
	return (flags & ADMIN_BAN) != 0
}

// A spot as its line in the files, two decimals.
stock ad_spot_text(const Float:spot[AD_FIELDS], line[], len)
{
	formatex(line, len, "%.2f %.2f %.2f  %.2f %.2f %.2f  %.2f %.2f", spot[AD_X], spot[AD_Y], spot[AD_Z], spot[AD_PITCH], spot[AD_YAW], spot[AD_ROLL], spot[AD_WIDTH], spot[AD_HEIGHT])
}

stock ad_copy(const Float:from[AD_FIELDS], Float:to[AD_FIELDS])
{
	for (new i = 0; i < AD_FIELDS; i++)
		to[i] = from[i]
}

// Makes a spot's entity: the sprite at the wall point (AD_OFFSET in front of it), facing out, drawn to fit the frame.
stock ad_spawn(target, const Float:spot[AD_FIELDS], const sprite[], pixelWidth, pixelHeight)
{
	new ent = engfunc(EngFunc_CreateNamedEntity, target)
	if (!ent)
		return 0
	new Float:origin[3], Float:angles[3]
	ad_origin(spot, origin)
	angles[0] = spot[AD_PITCH]
	angles[1] = spot[AD_YAW]
	angles[2] = spot[AD_ROLL]
	set_pev(ent, pev_classname, "frag16_advert")
	engfunc(EngFunc_SetModel, ent, sprite)
	engfunc(EngFunc_SetOrigin, ent, origin)
	set_pev(ent, pev_angles, angles)
	set_pev(ent, pev_movetype, MOVETYPE_NONE)
	set_pev(ent, pev_solid, SOLID_NOT)
	set_pev(ent, pev_rendermode, kRenderNormal)
	set_pev(ent, pev_scale, ad_scale(spot[AD_WIDTH], spot[AD_HEIGHT], pixelWidth, pixelHeight))
	set_pev(ent, pev_frame, 0.0)
	return ent
}
