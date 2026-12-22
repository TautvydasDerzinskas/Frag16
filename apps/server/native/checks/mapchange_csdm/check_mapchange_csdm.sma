// A map change without rounds, in CSDM: everyone is frozen for the last 5 seconds on the clock, whoever comes back
// during them too. Withdrawing the change frees them, and a second one runs to changelevel.
#include "check_mapchange.inc"

#define TASK_WATCH 1

new g_Runs, g_Deadline, g_Clip
new Float:g_FrozenAt, Float:g_At[2][3]

public plugin_init()
{
	register_plugin("Check: map change in CSDM", "1.0", "Frag16 Server")
	if (map_changed()) return
	check_expect("csdm players move and shoot before the freeze")
	check_expect("csdm freeze starts 5 seconds before the change")
	check_expect("csdm freeze stops movement")
	check_expect("csdm freeze stops shots")
	check_expect("csdm freeze catches a respawn")
	check_expect("csdm withdrawn change unfreezes everyone")
	check_expect("csdm map changes 5 seconds into the freeze")
	check_bots_init()
	set_task(2.0, "begin")
}

public begin()
{
	add_players()
	// The game holds everyone until the match starts, a few seconds after both teams have a player.
	set_task(8.0, "schedule")
}

public schedule()
{
	check_spawn(g_First)
	check_spawn(g_Second)
	g_FrozenAt = 0.0
	// Time to play before the first freeze. The second starts once its warning was up for 5 seconds.
	new seconds = g_Runs ? 7 : 11
	g_Deadline = get_systime() + seconds
	schedule_change(seconds, true)
	set_task(0.1, "watch", TASK_WATCH, _, _, "b")
	if (g_Runs++) return
	press(true)
	positions()
	set_task(1.0, "free")
}

// Runs forward and fires.
press(bool:on)
{
	g_CheckForward = on ? 250.0 : 0.0
	g_CheckButtons = on ? IN_FORWARD | IN_ATTACK : 0
}

positions()
{
	pev(g_First, pev_origin, g_At[0])
	pev(g_Second, pev_origin, g_At[1])
	g_Clip = clips()
}

clips()
{
	new clip, ammo, other
	get_user_weapon(g_First, clip, ammo)
	get_user_weapon(g_Second, other, ammo)
	return clip + other
}

bool:is_frozen(id)
{
	return is_user_alive(id) && (pev(id, pev_flags) & FL_FROZEN) != 0
}

public free()
{
	new Float:first = moved(g_First, g_At[0]), Float:second = moved(g_Second, g_At[1])
	new clip = clips()
	// One may stand against a wall.
	if (floatmax(first, second) > 20.0 && clip < g_Clip) check_pass("csdm players move and shoot before the freeze")
	else check_fail("csdm players move and shoot before the freeze", "moved %.0f and %.0f units, %d of %d rounds left", first, second, clip, g_Clip)
	press(false)
}

public watch()
{
	if (!is_frozen(g_First) || !is_frozen(g_Second)) return
	remove_task(TASK_WATCH)
	g_FrozenAt = get_gametime()
	if (g_Runs > 1) return
	new left = g_Deadline - get_systime()
	if (left == 4 || left == 5) check_pass("csdm freeze starts 5 seconds before the change")
	else check_fail("csdm freeze starts 5 seconds before the change", "%d seconds left", left)
	press(true)
	positions()
	set_task(0.7, "still")
}

public still()
{
	new Float:first = moved(g_First, g_At[0]), Float:second = moved(g_Second, g_At[1])
	if (first < 1.0 && second < 1.0) check_pass("csdm freeze stops movement")
	else check_fail("csdm freeze stops movement", "moved %.1f and %.1f units", first, second)
	check_int("csdm freeze stops shots", clips(), g_Clip)
	press(false)
	if (!check_kill(g_First, g_Second)) check_fail("csdm freeze catches a respawn", "the player did not die")
	set_task(2.8, "back")
}

public back()
{
	if (is_frozen(g_First)) check_pass("csdm freeze catches a respawn")
	else check_fail("csdm freeze catches a respawn", "alive %d, flags %d", is_user_alive(g_First), pev(g_First, pev_flags))
	server_cmd("frag16_rotation")
	set_task(0.3, "freed")
}

public freed()
{
	new first = pev(g_First, pev_flags) & FL_FROZEN, second = pev(g_Second, pev_flags) & FL_FROZEN
	if (!first && !second) check_pass("csdm withdrawn change unfreezes everyone")
	else check_fail("csdm withdrawn change unfreezes everyone", "flags %d and %d", first, second)
	// Longer than the first change had left: it must not come.
	set_task(2.0, "schedule")
}

public plugin_end()
{
	if (map_changed()) return
	mark_change()
	new Float:after = get_gametime() - g_FrozenAt
	if (g_Runs == 2 && g_FrozenAt > 0.0 && after > 4.5 && after < 5.9) check_pass("csdm map changes 5 seconds into the freeze")
	else check_fail("csdm map changes 5 seconds into the freeze", "change %d, frozen %.1f seconds", g_Runs, after)
}
