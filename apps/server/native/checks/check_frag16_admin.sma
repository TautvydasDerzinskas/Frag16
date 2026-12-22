// Frag16 Server's admins (plugins/frag16_admin.sma): its rules (frag16_admin.inc), that it runs with its commands
// listed for everyone, and that Frag16 Server's console commands write invite codes and password admins to its file,
// hashed, and remove them again; and that its hashes are the ones Frag16 Server writes.
#include <amxmodx>
#include <amxmisc>
#include "check.inc"
#include "frag16_admin.inc"

new g_Code[65], g_Password[65], g_InviteId[16]

new const COMMANDS[][] = { "oa_list", "oa_kick", "oa_ban", "oa_slap", "oa_slay", "oa_team", "oa_map", "oa_vote",
	"oa_restart", "oa_newgame", "oa_bots", "oa_grant", "oa_revoke", "admin" }

public plugin_init()
{
	register_plugin("Check: Frag16 Server admin", "1.0", "Frag16 Server")
	check_expect("admin plugin runs")
	check_expect("admin commands are listed")
	check_expect("each action needs its role")
	check_expect("no one acts on an admin")
	check_expect("who may give which role")
	check_expect("moderators ban for a day at most")
	check_expect("invite codes are read loosely")
	check_expect("the map vote's winner")
	check_expect("role names")
	check_expect("scoreboard shields")
	check_expect("who is never kicked as idle")
	check_expect("an invite code is saved hashed")
	check_expect("a password admin is saved hashed")
	check_expect("Frag16 Server removes an entry")
	check_expect("the map now is marked as played")
	check_expect("hashes read as Frag16 Server writes them")
	check_expect("list lines fit the console")
	check_expect("who is on the server's own computer")
	check_expect("an address is split from its port")
	check_expect("roles on the server's own computer")
}

public plugin_cfg()
{
	// Own and not bridged is local; own and bridged is local only for the host's own browser; a foreign address never.
	new who[9]
	who[0] = oa_local(true, false, false) ? 'y' : 'n'
	who[1] = oa_local(true, true, false) ? 'y' : 'n'
	who[2] = oa_local(true, true, true) ? 'y' : 'n'
	who[3] = oa_local(false, false, false) ? 'y' : 'n'
	who[4] = oa_loopback("127.0.0.1") ? 'y' : 'n'
	who[5] = oa_loopback("127.9.8.7") ? 'y' : 'n'
	who[6] = oa_loopback("192.168.1.127") ? 'y' : 'n'
	who[7] = oa_loopback("10.127.0.1") ? 'y' : 'n'
	check_string("who is on the server's own computer", who, "ynynyynn")
	new roles[6]
	roles[0] = '0' + oa_local_role(OA_NONE, true, true, false)
	roles[1] = '0' + oa_local_role(OA_OWNER, true, true, false)
	roles[2] = '0' + oa_local_role(OA_NONE, true, false, false)
	roles[3] = '0' + oa_local_role(OA_NONE, false, true, false)
	roles[4] = '0' + oa_local_role(OA_MODERATOR, true, true, true)
	check_string("roles on the server's own computer", roles, "23001")
	new ip[32], port, split[64], bare[32], noPort
	oa_split_address("192.168.1.20:27005", ip, charsmax(ip), port)
	oa_split_address("10.0.0.1", bare, charsmax(bare), noPort)
	formatex(split, charsmax(split), "%s %d, %s %d", ip, port, bare, noPort)
	check_string("an address is split from its port", split, "192.168.1.20 27005, 10.0.0.1 0")
	check_int("scoreboard shields", oa_badge_bit(1, OA_ADMIN) | oa_badge_bit(32, OA_OWNER)
		| oa_badge_bit(3, OA_MODERATOR) | oa_badge_bit(30, OA_NONE), 32769)
	hash_string("7K2QX9", Hash_Sha256, g_Code, charsmax(g_Code))
	hash_string("hunter2", Hash_Sha256, g_Password, charsmax(g_Password))
	new plugin = is_plugin_loaded("frag16_admin.amxx", true), status[16], unused[2]
	if (plugin < 0) {
		check_fail("admin plugin runs", "frag16_admin.amxx isn't loaded")
	} else {
		get_plugin(plugin, unused, 0, unused, 0, unused, 0, unused, 0, status, charsmax(status))
		check_string("admin plugin runs", status, "running")
	}

	new listed[16]
	for (new i = 0; i < sizeof(COMMANDS); i++)
		listed[i] = has_command(COMMANDS[i]) ? 'y' : 'n'
	check_string("admin commands are listed", listed, "yyyyyyyyyyyyyy")

	new needs[16]
	for (new action = OA_SLAP; action <= OA_NEWGAME; action++)
		needs[action] = '0' + oa_needs(action)
	check_string("each action needs its role", needs, "1111112222312")

	// A moderator kicks a player but not a moderator; an admin no admin, the owner no admin either. The owner takes an
	// admin's role away but not an owner's, an admin no one's. No role, no kick. The console does anything. A
	// moderator can't change the map; an admin can.
	new may[16]
	yes_no(may, 0, oa_may(OA_MODERATOR, OA_KICK, OA_NONE))
	yes_no(may, 1, oa_may(OA_MODERATOR, OA_KICK, OA_MODERATOR))
	yes_no(may, 2, oa_may(OA_ADMIN, OA_KICK, OA_MODERATOR))
	yes_no(may, 3, oa_may(OA_OWNER, OA_BAN, OA_ADMIN))
	yes_no(may, 4, oa_may(OA_OWNER, OA_REVOKE, OA_ADMIN))
	yes_no(may, 5, oa_may(OA_OWNER, OA_REVOKE, OA_OWNER))
	yes_no(may, 6, oa_may(OA_ADMIN, OA_REVOKE, OA_MODERATOR))
	yes_no(may, 7, oa_may(OA_NONE, OA_KICK, OA_NONE))
	yes_no(may, 8, oa_may(OA_NONE, OA_KICK, OA_OWNER, true))
	yes_no(may, 9, oa_may(OA_MODERATOR, OA_MAP))
	yes_no(may, 10, oa_may(OA_ADMIN, OA_MAP))
	yes_no(may, 11, oa_may(OA_MODERATOR, OA_NEWGAME))
	yes_no(may, 12, oa_may(OA_ADMIN, OA_NEWGAME))
	check_string("no one acts on an admin", may, "yNNNyNNNyNyNy")

	// The owner gives admin and moderator, not owner; an admin gives moderator only; a moderator nothing. Only the
	// console makes owners, and no one gives "no role".
	new grant[16]
	yes_no(grant, 0, oa_may_grant(OA_OWNER, OA_ADMIN))
	yes_no(grant, 1, oa_may_grant(OA_OWNER, OA_MODERATOR))
	yes_no(grant, 2, oa_may_grant(OA_OWNER, OA_OWNER))
	yes_no(grant, 3, oa_may_grant(OA_ADMIN, OA_MODERATOR))
	yes_no(grant, 4, oa_may_grant(OA_ADMIN, OA_ADMIN))
	yes_no(grant, 5, oa_may_grant(OA_MODERATOR, OA_MODERATOR))
	yes_no(grant, 6, oa_may_grant(OA_NONE, OA_OWNER, true))
	yes_no(grant, 7, oa_may_grant(OA_OWNER, OA_NONE))
	check_string("who may give which role", grant, "yyNyNNyN")

	// Minutes: a moderator 30 and 1440 but not 1441 or for ever (0); an admin for ever and a week; no one negative.
	new ban[16]
	yes_no(ban, 0, oa_ban_allowed(OA_MODERATOR, 30))
	yes_no(ban, 1, oa_ban_allowed(OA_MODERATOR, 1440))
	yes_no(ban, 2, oa_ban_allowed(OA_MODERATOR, 1441))
	yes_no(ban, 3, oa_ban_allowed(OA_MODERATOR, 0))
	yes_no(ban, 4, oa_ban_allowed(OA_ADMIN, 0))
	yes_no(ban, 5, oa_ban_allowed(OA_ADMIN, 10080))
	yes_no(ban, 6, oa_ban_allowed(OA_OWNER, -5))
	yes_no(ban, 7, oa_ban_allowed(OA_NONE, 0, true))
	check_string("moderators ban for a day at most", ban, "yyNNyyNy")

	new code[16], length = oa_code(" 7k2-qx9 ", code, charsmax(code))
	format(code, charsmax(code), "%s %d", code, length)
	check_string("invite codes are read loosely", code, "7K2QX9 6")

	new const none[] = { 0, 0, 0 }, tie[] = { 1, 3, 3 }, first[] = { 2, 0, 1 }
	check_int("the map vote's winner", oa_vote_winner(none, 3) * 100 + oa_vote_winner(tie, 3) * 10 + oa_vote_winner(first, 3), -90)

	check_int("role names", oa_role("Admin") * 1000 + oa_role("owner") * 100 + (oa_role("") + 2) * 10 + oa_role("boss") + 2, 2311)

	// Everyone with a role idles and spectates as long as they like (checks/check_admin_idle.sma sees it in a game).
	new idle[8]
	for (new role = OA_NONE; role <= OA_OWNER; role++)
		yes_no(idle, role, oa_never_idle(role))
	check_string("who is never kicked as idle", idle, "Nyyy")

	// oa_list's lines, packed with long map names: AMX Mod X cuts what passes 125 bytes, and a cut entry is a wrong map.
	new packed[OA_LIST_LINE + 1], longest, lines = 1
	for (new i = 0; i < 40; i++) {
		if (!oa_pack(packed, " de_dust2_long_remake:525600")) {
			lines++
			packed[0] = 0
			oa_pack(packed, " de_dust2_long_remake:525600")
		}
		longest = max(longest, strlen(packed))
	}
	if (strlen("[oa] m") + longest <= 125 && lines > 1)
		check_pass("list lines fit the console")
	else
		check_fail("list lines fit the console", "the longest line is %d bytes, over %d lines", strlen("[oa] m") + longest, lines)

	// Frag16 Server hashes invite codes and passwords with Node's SHA-256, as lower-case hex (tests/admins.test.ts).
	new abc[65]
	hash_string("abc", Hash_Sha256, abc, charsmax(abc))
	check_string("hashes read as Frag16 Server writes them", abc, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")

	// Frag16 Server's console commands, as Frag16 Server sends them. The engine runs them after this frame.
	server_cmd("oa_invite 7k2-qx9 admin 10")
	server_cmd("oa_password Viper %s moderator", g_Password)
	set_task(1.0, "check_saved")

	new map[32], path[128], line[384], file
	get_mapname(map, charsmax(map))
	get_datadir(path, charsmax(path))
	add(path, charsmax(path), "/frag16_maps.ini")
	file = fopen(path, "rt")
	new played[32], at[16], ago = -1
	while (file && fgets(file, line, charsmax(line))) {
		if (parse(line, played, charsmax(played), at, charsmax(at)) == 2 && equal(played, map))
			ago = get_systime() - str_to_num(at)
	}
	if (file)
		fclose(file)
	if (ago >= 0 && ago < 120)
		check_pass("the map now is marked as played")
	else
		check_fail("the map now is marked as played", "%s played %d seconds ago", map, ago)
}

public check_saved()
{
	new line[384], unused[2]
	if (find_entry(g_Code, line, charsmax(line)) && contain(line, "^"invite^"") == 0 && contain(line, "^"admin^" ^"code^"") > 0)
		check_pass("an invite code is saved hashed")
	else
		check_fail("an invite code is saved hashed", "got ^"%s^"", line)
	parse(line, unused, 0, g_InviteId, charsmax(g_InviteId))

	new expected[200]
	formatex(expected, charsmax(expected), "^"moderator^" ^"password^" ^"viper^" ^"%s^" ^"0^" ^"Viper^" ^"Frag16 Server^"", g_Password)
	if (find_entry(g_Password, line, charsmax(line)) && contain(line, expected) > 0 && contain(line, "hunter2") < 0)
		check_pass("a password admin is saved hashed")
	else
		check_fail("a password admin is saved hashed", "got ^"%s^"", line)

	server_cmd("oa_remove %s", g_InviteId)
	set_task(1.0, "check_removed")
}

public check_removed()
{
	new line[384]
	if (g_InviteId[0] && !find_entry(g_Code, line, charsmax(line)) && find_entry(g_Password, line, charsmax(line)))
		check_pass("Frag16 Server removes an entry")
	else
		check_fail("Frag16 Server removes an entry", "entry %s still there, or the other gone", g_InviteId)
}

yes_no(text[], at, bool:value)
{
	text[at] = value ? 'y' : 'N'
}

// The line of frag16_admins.ini holding `value`, if any.
bool:find_entry(const value[], line[], len)
{
	new path[128]
	get_datadir(path, charsmax(path))
	add(path, charsmax(path), "/frag16_admins.ini")
	new file = fopen(path, "rt")
	line[0] = 0
	if (!file)
		return false
	new bool:found = false
	while (!found && fgets(file, line, len))
		found = line[0] != ';' && contain(line, value) >= 0
	fclose(file)
	if (!found)
		line[0] = 0
	return found
}

// Among the listed console commands: commands registered with the default access aren't listed.
bool:has_command(const name[])
{
	// A description buffer of no length makes the core write past it, so it gets a real one.
	new command[32], info[128], flags
	for (new i = 0, count = get_concmdsnum(-1); i < count; i++) {
		get_concmd(i, command, charsmax(command), flags, info, charsmax(info), -1)
		if (equal(command, name))
			return true
	}
	return false
}
