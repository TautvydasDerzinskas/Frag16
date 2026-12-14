// GunGame's rules (plugins/gungame.inc), as frag16_gungame.sma applies them: the kills a level needs, what a kill
// with the level's weapon, another weapon or the knife does, the win, and who leads.
#include <amxmodx>
#include "gungame.inc"
#include "check.inc"

public plugin_init()
{
	register_plugin("Check: GunGame", "1.0", "Frag16 Server")
	check_expect("gungame ladder ends with the grenade and the knife")
	check_expect("gungame a gun level needs two kills")
	check_expect("gungame a gun level needs the host's kills")
	check_expect("gungame one kill a gun moves up at once")
	check_expect("gungame three kills a gun move up on the third")
	check_expect("gungame a kill with the level's weapon counts")
	check_expect("gungame the level's last kill moves up")
	check_expect("gungame another weapon doesn't count")
	check_expect("gungame the grenade level takes grenade kills")
	check_expect("gungame a knife kill steals a level")
	check_expect("gungame a knife kill never takes the victim below level 1")
	check_expect("gungame a knife kill on the last level wins")
	check_expect("gungame the leader is the highest, then the first there")
}

public plugin_cfg()
{
	check_int("gungame ladder ends with the grenade and the knife",
		equal(GG_LADDER[GG_LEVELS - 2], "weapon_hegrenade") && equal(GG_LADDER[GG_LEVELS - 1], "weapon_knife"), 1)
	check_int("gungame a gun level needs two kills", gg_need(1) * 10 + gg_need(GG_LEVELS - 1), 21)
	// The grenade and the knife take one kill however many a gun takes.
	check_int("gungame a gun level needs the host's kills", gg_need(1, 1) * 1000 + gg_need(GG_LEVELS - 2, 3) * 100 +
		gg_need(GG_LEVELS - 1, 3) * 10 + gg_need(GG_LEVELS, 3), 1311)
	new one = 1, oneKills = 0, oneVictim = 5
	check_int("gungame one kill a gun moves up at once", gg_kill(one, oneKills, oneVictim, "glock18", 1) * 100 + one * 10 + oneKills,
		GG_LEVEL_UP * 100 + 20)
	new three = 1, threeKills = 0, threeVictim = 5
	new steps = gg_kill(three, threeKills, threeVictim, "glock18", 3) * 100 + gg_kill(three, threeKills, threeVictim, "glock18", 3) * 10
	check_int("gungame three kills a gun move up on the third", steps * 1000 + gg_kill(three, threeKills, threeVictim, "glock18", 3) * 100 +
		three * 10 + threeKills, (GG_KILL * 110) * 1000 + GG_LEVEL_UP * 100 + 20)

	// Level 1 is the Glock.
	new level = 1, kills = 0, victim = 5
	new first = gg_kill(level, kills, victim, "glock18")
	check_int("gungame a kill with the level's weapon counts", first * 100 + level * 10 + kills, GG_KILL * 100 + 11)
	new second = gg_kill(level, kills, victim, "glock18")
	check_int("gungame the level's last kill moves up", second * 100 + level * 10 + kills, GG_LEVEL_UP * 100 + 20)
	check_int("gungame another weapon doesn't count", gg_kill(level, kills, victim, "ak47") * 100 + level * 10 + kills,
		GG_NOTHING * 100 + 20)

	level = GG_LEVELS - 1
	kills = 0
	check_int("gungame the grenade level takes grenade kills", gg_kill(level, kills, victim, "grenade") * 100 + level,
		GG_LEVEL_UP * 100 + GG_LEVELS)

	level = 4
	victim = 5
	check_int("gungame a knife kill steals a level", gg_kill(level, kills, victim, "knife") * 100 + level * 10 + victim,
		GG_STEAL * 100 + 54)
	victim = 1
	gg_kill(level, kills, victim, "knife")
	check_int("gungame a knife kill never takes the victim below level 1", victim, 1)

	level = GG_LEVELS
	check_int("gungame a knife kill on the last level wins", gg_kill(level, kills, victim, "knife") * 10 +
		gg_kill(level, kills, victim, "glock18"), GG_WIN * 10 + GG_NOTHING)

	// Players 1 to 3: 2 and 3 share the top level, and 3 got there first. Player 4 hasn't spawned.
	new levels[5] = { 0, 4, 9, 9, 0 }
	new Float:reached[5] = { 0.0, 1.0, 30.0, 20.0, 0.0 }
	check_int("gungame the leader is the highest, then the first there", gg_leader(levels, reached, 5), 3)
}
