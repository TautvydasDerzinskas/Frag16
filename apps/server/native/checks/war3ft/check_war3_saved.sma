// War3FT with saved XP (wc3_save_xp 1) in a server of its own, installed as Frag16 Server installs it when a host
// chooses saved XP: with AMX Mod X's SQLite module. War3FT opens its database a second after the map starts. Then two
// fake clients join, the first with a web client's browser secret, and War3FT must keep a row for each in its database
// under Frag16 Server's key for them (plugins/player_id.inc): the secret's SHA-256 for the web player, the name for the
// other. The checks read War3FT's database through the SQLite module as War3FT does, and run a threaded query, as
// War3FT does when a player leaves.
#include <amxmodx>
#include <fakemeta>
#include <sqlx>
#include "check.inc"
#include "check_game.inc"

#define SECRET "frag16 check secret"
// SHA-256 of SECRET, as the admin plugin and the vote kick know the web player too.
#define SECRET_KEY "3cf2c3a15b544093c73a6bdef7281b74af721328d3d0c9476c766e0be35ae16e"

new Handle:g_Tuple
new g_Web, g_Other, g_Updates[33]

public plugin_init()
{
	register_plugin("Check: War3FT saved XP", "1.0", "Frag16 Server")
	check_expect("war3ft plugins run")
	check_expect("war3ft keeps its tables in sqlite")
	check_expect("war3ft knows a web player by their browser")
	check_expect("war3ft knows another player by name")
	check_expect("sqlite answers threaded queries")
	check_expect("war3ft sends both unselected races once")
	register_message(get_user_msgid("StatusValue"), "score_update")
	check_bots_init()
}

public plugin_cfg()
{
	check_plugins_run("war3ft plugins run")
	SQL_SetAffinity("sqlite")
	g_Tuple = SQL_MakeDbTuple("", "", "", "war3ft")
	// War3FT's database is open by then.
	set_task(3.0, "join")
}

public join()
{
	g_Web = check_add_bot("Frag16 Server web")
	// In the same frame, so the userinfo change that makes AMX Mod X count the client carries it.
	if (g_Web) {
		set_user_info(g_Web, "_oa", SECRET)
		set_user_info(g_Web, "_hud", "web")
	}
	g_Other = check_add_bot("Frag16 Server Other")
	set_task(2.0, "read")
	SQL_ThreadQuery(g_Tuple, "threaded", "SELECT 6 * 7")
}

public threaded(failstate, Handle:query, error[], errnum, data[], size, Float:queuetime)
{
	if (failstate != TQUERY_SUCCESS) check_fail("sqlite answers threaded queries", "%d: %s", errnum, error)
	else check_int("sqlite answers threaded queries", SQL_ReadResult(query, 0), 42)
}

public score_update(msg, dest, id)
{
	new player = get_msg_arg_int(1) - 64
	if (id == g_Web && player >= 1 && player <= 32 && get_msg_arg_int(2) == 0)
		g_Updates[player]++
}

public read()
{
	if (g_Updates[g_Web] == 1 && g_Updates[g_Other] == 1)
		check_pass("war3ft sends both unselected races once")
	else check_fail("war3ft sends both unselected races once", "self %d, other %d", g_Updates[g_Web], g_Updates[g_Other])
	new error[128], code
	new Handle:db = SQL_Connect(g_Tuple, code, error, charsmax(error))
	if (db == Empty_Handle) {
		check_fail("war3ft keeps its tables in sqlite", "could not open war3ft's database: %s", error)
		check_fail("war3ft knows a web player by their browser", "no database")
		check_fail("war3ft knows another player by name", "no database")
		return
	}
	check_int("war3ft keeps its tables in sqlite", count(db, "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('wc3_player', 'wc3_player_race', 'wc3_player_skill')"), 3)
	new query[192]
	formatex(query, charsmax(query), "SELECT COUNT(*) FROM wc3_player WHERE player_steamid = '%s'", SECRET_KEY)
	check_int("war3ft knows a web player by their browser", count(db, query), 1)
	formatex(query, charsmax(query), "SELECT COUNT(*) FROM wc3_player WHERE player_steamid = '%s'", "name:frag16 server other")
	check_int("war3ft knows another player by name", count(db, query), 1)
	SQL_FreeHandle(db)
}

// The first column of the query's first row, or -1 when it fails.
count(Handle:db, const query[])
{
	new Handle:result = SQL_PrepareQuery(db, "%s", query)
	new value = -1
	if (SQL_Execute(result) && SQL_MoreResults(result)) {
		value = SQL_ReadResult(result, 0)
	} else {
		new error[128]
		SQL_QueryError(result, error, charsmax(error))
		server_print("[check] query failed: %s: %s", query, error)
	}
	SQL_FreeHandle(result)
	return value
}
