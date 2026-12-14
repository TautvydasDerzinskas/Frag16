// CSX's round stats with bots, which StatsX's round-end awards (best score, most damage) are made of. Two fake clients
// join opposite teams, as YaPB's bots do, and one hurts the other: the round stats of the one who hit must count the
// hit and its damage, and neither bot may enter the ranking. Upstream CSX leaves out anything a bot takes part in
// unless bots are ranked, so a round against bots had no awards.
#include <amxmodx>
#include <fakemeta>
#include <hamsandwich>
#include <csx>
#include "check.inc"

new g_Shooter
new g_Target

public plugin_init()
{
	register_plugin("Check: csx", "1.0", "Frag16 Server")
	check_expect("csx round stats count a bot's hit")
	check_expect("csx round stats count a bot's damage")
	check_expect("csx leaves bots out of the ranking")
}

public plugin_cfg()
{
	// Players join after the first frames.
	set_task(1.0, "join")
}

public join()
{
	g_Shooter = add_bot("Frag16 Server shooter")
	g_Target = add_bot("Frag16 Server target")
	if (!g_Shooter || !g_Target) {
		check_fail("csx round stats count a bot's hit", "could not create the fake clients")
		return
	}
	set_task(0.5, "teams")
}

public teams()
{
	engclient_cmd(g_Shooter, "jointeam", "1")
	engclient_cmd(g_Shooter, "joinclass", "1")
	engclient_cmd(g_Target, "jointeam", "2")
	engclient_cmd(g_Target, "joinclass", "1")
	// Two teams start the game: "Game Commencing" restarts the round 3 seconds on, and the restart's spawn clears the
	// round's stats. The hit comes after it.
	set_task(5.0, "hurt")
}

public hurt()
{
	new bots[2]
	bots[0] = g_Shooter
	bots[1] = g_Target
	for (new i = 0; i < sizeof(bots); i++) {
		if (!is_user_alive(bots[i])) dllfunc(DLLFunc_Spawn, bots[i])
		// The game's spawn clears the fake client flag, which bot plugins set again every frame.
		set_pev(bots[i], pev_flags, pev(bots[i], pev_flags) | FL_FAKECLIENT)
	}
	if (!is_user_alive(g_Target)) {
		check_fail("csx round stats count a bot's hit", "the target did not spawn")
		return
	}
	ExecuteHamB(Ham_TakeDamage, g_Target, g_Shooter, g_Shooter, 30.0, DMG_BULLET)
	// The game sends the target its Damage message from PreThink, where CSX records the hit.
	dllfunc(DLLFunc_PlayerPreThink, g_Target)

	new stats[STATSX_MAX_STATS], body[MAX_BODYHITS]
	if (!get_user_rstats(g_Shooter, stats, body)) {
		check_fail("csx round stats count a bot's hit", "CSX has no round stats for a bot")
		check_fail("csx round stats count a bot's damage", "CSX has no round stats for a bot")
	} else {
		check_int("csx round stats count a bot's hit", stats[STATSX_HITS], 1)
		if (stats[STATSX_DAMAGE] > 0) check_pass("csx round stats count a bot's damage")
		else check_fail("csx round stats count a bot's damage", "got %d", stats[STATSX_DAMAGE])
	}
	check_int("csx leaves bots out of the ranking", get_user_stats(g_Shooter, stats, body), 0)
}

// As bot plugins do: the game builds its player, which clears the fake client flag, so it is set again. The next
// userinfo change then makes AMX Mod X count the client. Xash applies that change on the next frame.
add_bot(const name[])
{
	new bot = engfunc(EngFunc_CreateFakeClient, name)
	if (!bot) return 0
	new reject[128]
	dllfunc(DLLFunc_ClientConnect, bot, name, "127.0.0.1", reject)
	dllfunc(DLLFunc_ClientPutInServer, bot)
	set_pev(bot, pev_flags, pev(bot, pev_flags) | FL_FAKECLIENT)
	set_user_info(bot, "model", "gign")
	return bot
}
