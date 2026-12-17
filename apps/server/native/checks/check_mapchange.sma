#include <amxmodx>
#include "check.inc"
#include "mapchange.inc"

public plugin_init()
{
	register_plugin("Check: map rotation", "1.0", "Frag16 Server")
	check_expect("rotation previews at freeze time")
	check_expect("rotation keeps a short round from ending the map early")
	check_expect("rotation marks the live round at the deadline")
	check_expect("rotation waits through bomb overtime")
	check_expect("rotation changes at round end")
	check_expect("rotation warns deathmatch")
	check_expect("rotation changes without rounds")
	check_expect("rotation of empty server")
}

public plugin_cfg()
{
	check_int("rotation previews at freeze time", rotation_action(140, 153, true, false, true, ROT_WAIT, 0), ROT_SOON)
	check_int("rotation keeps a short round from ending the map early", rotation_action(50, 0, false, false, true, ROT_SOON, 90), ROT_WAIT)
	check_int("rotation marks the live round at the deadline", rotation_action(0, 0, true, false, true, ROT_SOON, 140), ROT_LAST)
	check_int("rotation waits through bomb overtime", rotation_action(-35, 0, true, false, true, ROT_LAST, 35), ROT_WAIT)
	check_int("rotation changes at round end", rotation_action(-36, 0, false, false, true, ROT_LAST, 36), ROT_CHANGE)
	check_int("rotation warns deathmatch", rotation_action(15, 0, true, true, true, ROT_WAIT, 0), ROT_SOON)
	check_int("rotation changes without rounds", rotation_action(0, 0, true, true, true, ROT_SOON, 15), ROT_CHANGE)
	check_int("rotation of empty server", rotation_action(0, 0, true, false, false, ROT_WAIT, 0), ROT_CHANGE)
}
