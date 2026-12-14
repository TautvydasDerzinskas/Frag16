// Frag16 Server's vote kick (plugins/votekick.sma): that it runs on a server with the required plugins, with its
// commands, and its rules from votekick.inc, which the plugin decides with.
#include <amxmodx>
#include "check.inc"
#include "votekick.inc"

public plugin_init()
{
	register_plugin("Check: vote kick", "1.0", "Frag16 Server")
	check_expect("vote kick plugin runs")
	check_expect("vote kick command")
	check_expect("vote kick needs 60% and at least 2 yes")
	check_expect("vote kick ends once decided")
	check_expect("vote kick fails when time is up")
	check_expect("vote kick only for the dead on a team")
	check_expect("vote kick needs 5 kills")
	check_expect("vote kick wait")
	check_expect("vote kick needs 3 on the team")
	check_expect("vote kick needs someone to kick")
	check_expect("vote kick when ready")
	check_expect("vote kick keys by browser secret")
	check_expect("vote kick keys by ID")
	check_expect("vote kick never keys by address")
	check_expect("vote kick keys by name")
}

public plugin_cfg()
{
	new plugin = is_plugin_loaded("votekick.amxx", true), status[16], unused[2]
	if (plugin < 0) {
		check_fail("vote kick plugin runs", "votekick.amxx isn't loaded")
	} else {
		get_plugin(plugin, unused, 0, unused, 0, unused, 0, unused, 0, status, charsmax(status))
		check_string("vote kick plugin runs", status, "running")
	}
	check_int("vote kick command", has_command("votekick") && has_command("say /votekick") && has_command("say_team /votekick"), 1)

	// Two voters need both; ten voters need 6 (60%, rounded up).
	check_int("vote kick needs 60% and at least 2 yes", vk_needed(1) * 1000000 + vk_needed(2) * 10000 + vk_needed(4) * 100 + vk_needed(9), 2020306)
	// Passed at the needed yes; failed once the no votes leave too few; open while it could go either way.
	check_int("vote kick ends once decided", (vk_outcome(3, 0, 4, false) + 1) * 100 + (vk_outcome(1, 2, 4, false) + 1) * 10 + vk_outcome(2, 1, 4, false) + 1, 201)
	check_int("vote kick fails when time is up", vk_outcome(2, 0, 4, true) * 10 + vk_outcome(3, 0, 4, true), -9)

	new value
	check_int("vote kick only for the dead on a team", vk_state(true, true, 9, 0, false, 4, 3, value) * 10 + vk_state(false, false, 9, 0, false, 4, 3, value), VK_HIDDEN)
	check_int("vote kick needs 5 kills", vk_state(true, false, 2, 0, false, 4, 3, value) * 100 + value, VK_KILLS * 100 + 3)
	check_int("vote kick wait", vk_state(true, false, 7, 120, false, 4, 3, value) * 1000 + value, VK_WAIT * 1000 + 120)
	check_int("vote kick needs 3 on the team", vk_state(true, false, 7, 0, false, 2, 1, value) * 100 + value, VK_TEAM * 100 + VK_MIN_TEAM)
	check_int("vote kick needs someone to kick", vk_state(true, false, 7, 0, false, 3, 0, value) * 100 + value, VK_TEAM * 100)
	check_int("vote kick when ready", vk_state(true, false, 5, 0, false, 3, 2, value) * 10 + vk_state(true, false, 5, 0, true, 3, 2, value), VK_READY * 10 + VK_RUNNING)

	new key[72]
	vk_key("9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08", "ID_0a1b2c3d", "Web player", key, charsmax(key))
	check_string("vote kick keys by browser secret", key, "key 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08")
	vk_key("", "ID_0a1b2c3d", "Desktop player", key, charsmax(key))
	check_string("vote kick keys by ID", key, "id ID_0a1b2c3d")
	// A LAN player's ID names no one, and neither does an address: web players share one.
	vk_key("", "ID_LAN", "LAN Player", key, charsmax(key))
	check_string("vote kick never keys by address", key, "name lan player")
	vk_key("", "ID_", "Say ^"Hi^"", key, charsmax(key))
	check_string("vote kick keys by name", key, "name say 'hi'")
}

// Among the listed client commands: the plugin lists its own, where commands registered with the default access aren't.
bool:has_command(const name[])
{
	// A description buffer of no length makes the core write past it, so it gets a real one.
	new command[32], info[128], flags
	for (new i = 0, count = get_clcmdsnum(-1); i < count; i++) {
		get_clcmd(i, command, charsmax(command), flags, info, charsmax(info), -1)
		if (equal(command, name))
			return true
	}
	return false
}
