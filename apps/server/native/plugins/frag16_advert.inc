// The advertisement plugin's rules (frag16_advert.sma), as pure functions its runtime check (checks/check_advert.sma)
// tests too. They read the lines of configs/frag16_advert.ini, which Frag16 Server writes (src/main/advert.ts):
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
