// CSDM's guns (plugins/csdm.inc), as frag16_csdm.sma reads "csdm_guns <primary> <pistol>" from the web HUD: each
// name the HUD offers is known, "-" means none, and anything else is refused. And free for all's spawns
// (plugins/frag16_spawns.inc), as CSDM and GunGame pick them: a clear one from a random start, else the one with the
// most room.
#include <amxmodx>
#include "csdm.inc"
#include "frag16_spawns.inc"
#include "check.inc"

public plugin_init()
{
	register_plugin("Check: CSDM", "1.0", "Frag16 Server")
	check_expect("csdm knows each primary weapon")
	check_expect("csdm knows each pistol")
	check_expect("csdm takes - for none")
	check_expect("csdm refuses other names")
	check_expect("csdm names each gun in its menus")
	check_expect("spawns a spawn's room is its nearest player")
	check_expect("spawns a spawn has all the room with no one else")
	check_expect("spawns skip a spawn beside a player")
	check_expect("spawns start from a random spawn")
	check_expect("spawns take the most room when none is clear")
	check_expect("spawns take any spawn with no one else")
}

public plugin_cfg()
{
	check_int("csdm knows each primary weapon", dm_primary("ak47") * 100 + dm_primary("sg550"), 0 * 100 + 17)
	check_int("csdm knows each pistol", dm_pistol("deagle") * 10 + dm_pistol("elite"), 0 * 10 + 5)
	check_int("csdm takes - for none", dm_primary("-") * 10 + dm_pistol("-"), -11)
	// A pistol isn't a primary weapon, nor the other way round; neither is a weapon with its classname's prefix.
	check_int("csdm refuses other names", dm_primary("deagle") + dm_pistol("ak47") + dm_primary("weapon_ak47"), -6)
	check_int("csdm names each gun in its menus", sizeof(DM_PRIMARY_NAMES) * 100 + sizeof(DM_PISTOL_NAMES),
		sizeof(DM_PRIMARY) * 100 + sizeof(DM_PISTOL))

	// Three spawns along a line, 100 and 1,000 units from the first.
	new Float:spots[3][3] = { { 0.0, 0.0, 0.0 }, { 100.0, 0.0, 0.0 }, { 1000.0, 0.0, 0.0 } }
	new Float:players[2][3] = { { 50.0, 0.0, 0.0 }, { 0.0, 2000.0, 0.0 } }
	check_float("spawns a spawn's room is its nearest player", spawn_room(spots[2], players, 2), 950.0)
	check_float("spawns a spawn has all the room with no one else", spawn_room(spots[0], players, 0), SPAWN_EMPTY)
	// A player between the first two: only the third is clear, wherever the search starts.
	check_int("spawns skip a spawn beside a player", spawn_pick(spots, 3, players, 1, 0) * 10 + spawn_pick(spots, 3, players, 1, 1), 22)
	// A player at the first: both others are clear, and the search takes the first clear one from its start.
	players[0] = Float:{ 0.0, 0.0, 0.0 }
	spots[1] = Float:{ 1000.0, 1000.0, 0.0 }
	check_int("spawns start from a random spawn", spawn_pick(spots, 3, players, 1, 0) * 10 + spawn_pick(spots, 3, players, 1, 2), 12)
	// Players at either end of a short line: none is clear, and the middle has the most room.
	new Float:close[3][3] = { { 0.0, 0.0, 0.0 }, { 150.0, 0.0, 0.0 }, { 300.0, 0.0, 0.0 } }
	new Float:ends[2][3] = { { -10.0, 0.0, 0.0 }, { 310.0, 0.0, 0.0 } }
	check_int("spawns take the most room when none is clear", spawn_pick(close, 3, ends, 2, 0), 1)
	check_int("spawns take any spawn with no one else", spawn_pick(spots, 3, players, 0, 2) * 10 + spawn_pick(spots, 0, players, 0, 0), 20 - 1)
}
