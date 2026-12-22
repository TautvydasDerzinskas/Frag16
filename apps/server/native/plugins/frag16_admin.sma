// Frag16 Server's admins (design/admin-menu.html): roles, bans and the commands that the web HUD's command bar, and
// Frag16 Server's Players tab and Settings › Admins, send. With no Steam IDs or accounts, a player is known by a secret
// their browser keeps for this server and sends as userinfo "_oa", or on a desktop client by name and password ("_pw"),
// as AMX Mod X's own admin plugin does. Keys starting with "_" never reach other players, and only SHA-256 hashes are
// saved.
//
//   data/frag16_admins.ini   admins, invite codes and bans. Frag16 Server writes it while the server is stopped, this
//                             plugin while it runs (Frag16 Server then sends the oa_ commands below to its console).
//   data/frag16_players.ini  who is on, with their user ID and role, for Frag16 Server's Players tab
//   data/frag16_hosts.ini    the server computer's own addresses, and data/frag16_bridge.ini the web bridge's local ports
//                             (desktop app only): players on that computer are admins while frag16_local_admin is 1.
//   data/frag16_maplist.ini  the server's maps, written by Frag16 Server at launch
//   data/frag16_maps.ini     when each map last ran, for the command bar's "played yesterday"
//
// Each player's role goes to their HUD as StatusValue slot 44, again each time the game resets that HUD (reset_hud). An
// admin's command bar asks for its lists with oa_list, and gets them as console lines starting "[oa] ", which the web HUD
// reads and keeps out of the console. Players with a role are never kicked for idling, so they can spectate as long as
// they like.
#include <amxmodx>
#include <amxmisc>
#include <cstrike>
#include <fakemeta>
#include <message_stocks>
#include "frag16_admin.inc"
#include "frag16_hud.inc"
#include "votekick.inc"

#define ENTRIES 128
#define HASH_LEN 65
#define NAME_LEN 32
#define MAPS 256
#define TASK_PLAYERS 4401
#define TASK_VOTE 4402
#define TASK_CHANGE 4403

enum { E_NONE, E_ADMIN, E_INVITE, E_BAN }
// M_IP is a ban by address, which earlier versions made and this one neither makes nor applies (who()).
enum { M_KEY, M_PASSWORD, M_CODE, M_ID, M_IP, M_NAME }
new const TYPE_NAMES[][] = { "", "admin", "invite", "ban" }
new const MATCH_NAMES[][] = { "key", "password", "code", "id", "ip", "name" }

// The saved entries.
new g_Type[ENTRIES], g_Id[ENTRIES], g_ERole[ENTRIES], g_Match[ENTRIES], g_Value[ENTRIES][HASH_LEN]
new g_Secret[ENTRIES][HASH_LEN], g_Until[ENTRIES], g_EName[ENTRIES][NAME_LEN], g_By[ENTRIES][NAME_LEN], g_NextId = 1

// Each player: their role now, a role for this visit only, the hash of their browser's secret, and the role last sent.
new g_Role[MAX_PLAYERS + 1], g_SessionRole[MAX_PLAYERS + 1], g_Key[MAX_PLAYERS + 1][HASH_LEN], g_SentRole[MAX_PLAYERS + 1]
new Float:g_LastTry[MAX_PLAYERS + 1]
// Whether each player is on the server's own computer, and the variable (frag16_local_admin) that lets that count.
new bool:g_Local[MAX_PLAYERS + 1], g_LocalCvar
// Whether someone took that away from them, or gave them a lower role, for this visit.
new bool:g_LocalWaived[MAX_PLAYERS + 1]
new g_MsgStatusValue, g_NewGameForward
new g_SentBadges[MAX_PLAYERS + 1][2]

new g_Maps[MAPS][32], g_MapCount
new g_PlayedMap[MAPS][32], g_PlayedAt[MAPS], g_PlayedCount

new g_VoteMenu = -1, g_VoteMaps[OA_VOTE_MAPS][32], g_VoteCount, g_Votes[OA_VOTE_MAPS], g_ChangeTo[32]

public plugin_init()
{
	register_plugin("Frag16 Server admin", "1.0", "Frag16 Server")
	g_MsgStatusValue = get_user_msgid("StatusValue")
	// Plugins holding match state (GunGame levels, the map notice) implement a public frag16_new_game().
	g_NewGameForward = CreateMultiForward("frag16_new_game", ET_IGNORE)
	// Listed for everyone (ADMIN_ALL with a description), checked here against the player's role.
	register_concmd("oa_list", "cmd_list", ADMIN_ALL, "- sends an admin's command bar its lists", 0)
	register_concmd("oa_kick", "cmd_kick", ADMIN_ALL, "<userid> - kicks a player", 0)
	register_concmd("oa_ban", "cmd_ban", ADMIN_ALL, "<userid> <minutes, 0 until lifted> - bans a player", 0)
	register_concmd("oa_slap", "cmd_slap", ADMIN_ALL, "<userid> - slaps a player", 0)
	register_concmd("oa_slay", "cmd_slay", ADMIN_ALL, "<userid> - slays a player", 0)
	register_concmd("oa_team", "cmd_team", ADMIN_ALL, "<userid> <T|CT|SPEC> - moves a player to a team", 0)
	register_concmd("oa_map", "cmd_map", ADMIN_ALL, "<map> - changes the map", 0)
	register_concmd("oa_vote", "cmd_vote", ADMIN_ALL, "[maps] - starts a vote for the next map", 0)
	register_concmd("oa_restart", "cmd_restart", ADMIN_ALL, "- restarts the round", 0)
	register_concmd("oa_newgame", "cmd_newgame", ADMIN_ALL, "- starts a new game on this map: scores, levels and the map timer", 0)
	register_concmd("oa_bots", "cmd_bots", ADMIN_ALL, "<add|remove|kick> - adds or removes bots", 0)
	register_concmd("oa_grant", "cmd_grant", ADMIN_ALL, "<userid> <moderator|admin> - gives a player a role", 0)
	register_concmd("oa_revoke", "cmd_revoke", ADMIN_ALL, "<userid> - takes a player's role away", 0)
	register_concmd("admin", "cmd_redeem", ADMIN_ALL, "<code> - joins the admins with an invite code", 0)
	register_clcmd("say", "cmd_say")
	register_clcmd("say_team", "cmd_say")
	// Frag16 Server's, from the server console only.
	register_srvcmd("oa_invite", "srv_invite")
	register_srvcmd("oa_remove", "srv_remove")
	register_srvcmd("oa_password", "srv_password")
	register_srvcmd("oa_local", "srv_local")
	register_event("ResetHUD", "reset_hud", "b")
	g_LocalCvar = register_cvar("frag16_local_admin", "0")
	load_entries()
	load_maps()
	write_players()
	set_task(1.0, "send_roles", _, _, _, "b")
	set_task(1.0, "keep_staff", _, _, _, "b")
	set_task(60.0, "expire", _, _, _, "b")
	server_print("[Frag16] Admins ready")
}

// ---- Who is who ----

public client_authorized(id)
{
	identify(id)
	g_Local[id] = !is_user_bot(id) && is_local(id)
	g_LocalWaived[id] = false
	new ban = ban_of(id)
	if (ban >= 0) {
		new left[48]
		if (g_Until[ban]) {
			new minutes = max((g_Until[ban] - get_systime() + 59) / 60, 1)
			duration_text(minutes, left, charsmax(left))
			format(left, charsmax(left), "for %s more", left)
		} else {
			copy(left, charsmax(left), "until the host lifts it")
		}
		server_cmd("kick #%d ^"You're banned from this server %s.^"", get_user_userid(id), left)
	}
}

public client_putinserver(id)
{
	forget_sent(id)
	reserve_name(id, "")
	apply_role(id, role_of(id, ""))
	players_changed()
}

public client_infochanged(id)
{
	if (!is_user_connected(id))
		return
	new name[NAME_LEN], old[NAME_LEN]
	get_user_info(id, "name", name, charsmax(name))
	get_user_name(id, old, charsmax(old))
	if (equal(name, old))
		return
	if (!reserve_name(id, name))
		apply_role(id, role_of(id, name))
	players_changed()
}

public client_disconnected(id)
{
	new hadBadge = oa_badge_bit(id, g_Role[id])
	g_Role[id] = OA_NONE
	// Clear a departing admin's badge before another player takes this slot.
	if (hadBadge)
		send_badges(id)
	g_SessionRole[id] = OA_NONE
	g_Local[id] = false
	g_LocalWaived[id] = false
	g_Key[id][0] = 0
	g_SentRole[id] = -1
	players_changed()
}

// Reads the hash of the player's browser secret.
identify(id)
{
	new secret[64]
	get_user_info(id, "_oa", secret, charsmax(secret))
	g_Key[id][0] = 0
	if (secret[0])
		hash_string(secret, Hash_Sha256, g_Key[id], HASH_LEN - 1)
}

// The player's role from the saved admins (their key, or their name and password), or this visit's role. `name` is
// the name they're changing to, or "" for their name now.
role_of(id, const name[])
{
	new current[NAME_LEN], password[64], hashed[HASH_LEN], role = g_SessionRole[id]
	if (name[0]) copy(current, charsmax(current), name)
	else get_user_name(id, current, charsmax(current))
	strtolower(current)
	get_user_info(id, "_pw", password, charsmax(password))
	if (password[0])
		hash_string(password, Hash_Sha256, hashed, charsmax(hashed))
	for (new i = 0; i < ENTRIES; i++) {
		if (g_Type[i] != E_ADMIN)
			continue
		if ((g_Match[i] == M_KEY && g_Key[id][0] && equal(g_Value[i], g_Key[id])) ||
		    (g_Match[i] == M_PASSWORD && password[0] && equal(g_Value[i], current) && equal(g_Secret[i], hashed)))
			role = max(role, g_ERole[i])
	}
	// A player on the server's own computer is an admin, never lower than a role they already have. This is never saved.
	return oa_local_role(role, g_Local[id], get_pcvar_num(g_LocalCvar) != 0, g_LocalWaived[id])
}

// A name kept for an admin who signs in with a password: anyone else using it is renamed. True when renamed.
bool:reserve_name(id, const name[])
{
	new current[NAME_LEN], lower[NAME_LEN], password[64], hashed[HASH_LEN]
	if (name[0]) copy(current, charsmax(current), name)
	else get_user_name(id, current, charsmax(current))
	copy(lower, charsmax(lower), current)
	strtolower(lower)
	get_user_info(id, "_pw", password, charsmax(password))
	if (password[0])
		hash_string(password, Hash_Sha256, hashed, charsmax(hashed))
	for (new i = 0; i < ENTRIES; i++) {
		if (g_Type[i] == E_ADMIN && g_Match[i] == M_PASSWORD && equal(g_Value[i], lower) && !equal(g_Secret[i], hashed)) {
			new guest[NAME_LEN]
			formatex(guest, charsmax(guest), "Player %d", get_user_userid(id))
			set_user_info(id, "name", guest)
			tell(id, "The name %s belongs to an admin. Set your password with setinfo _pw in the console to use it.", current)
			return true
		}
	}
	return false
}

apply_role(id, role)
{
	g_Role[id] = role
	remove_user_flags(id)
	if (role > OA_NONE)
		set_user_flags(id, read_flags(OA_ROLE_FLAGS[role]))
	players_changed()
}

// The ban that keeps the player out, by index; -1 for none.
ban_of(id)
{
	new authid[44], name[NAME_LEN], now = get_systime()
	get_user_authid(id, authid, charsmax(authid))
	get_user_name(id, name, charsmax(name))
	strtolower(name)
	for (new i = 0; i < ENTRIES; i++) {
		if (g_Type[i] != E_BAN || (g_Until[i] && g_Until[i] <= now))
			continue
		switch (g_Match[i]) {
			case M_KEY: if (g_Key[id][0] && equal(g_Value[i], g_Key[id])) return i
			case M_ID: if (equal(g_Value[i], authid)) return i
			case M_NAME: if (equal(g_Value[i], name)) return i
		}
	}
	return -1
}

// How a ban knows the player again: their browser's secret, else their Xash3D ID, else their name. Never their
// address: web players all come from one, the host's bridge or frag16.com's relay, and a household or a school shares
// one too, so a ban by address would keep them all out.
who(id, &match, value[HASH_LEN])
{
	new authid[44]
	get_user_authid(id, authid, charsmax(authid))
	if (g_Key[id][0]) {
		match = M_KEY
		copy(value, HASH_LEN - 1, g_Key[id])
	} else if (frag16_specific_id(authid)) {
		match = M_ID
		copy(value, HASH_LEN - 1, authid)
	} else {
		match = M_NAME
		get_user_name(id, value, HASH_LEN - 1)
		strtolower(value)
	}
}

// ---- Commands ----

// Whether the player (or the server console, id 0) may do `action` to `target` (0 for no one). Tells them why not.
bool:allowed(id, action, target = 0)
{
	new targetRole = target ? g_Role[target] : OA_NONE
	if (oa_may(id ? g_Role[id] : OA_NONE, action, targetRole, id == 0))
		return true
	if (!id) server_print("[Frag16] Not allowed.")
	else if (g_Role[id] < oa_needs(action)) tell(id, "Your role can't do that.")
	else tell(id, "You can't do that to an admin.")
	return false
}

// The player whose user ID is argument `arg` ("12" or "#12"); 0, with a message, when they've left.
target_of(id, arg)
{
	new text[16]
	read_argv(arg, text, charsmax(text))
	new userid = str_to_num(text[text[0] == '#' ? 1 : 0])
	for (new p = 1; p <= MaxClients; p++) {
		if (is_user_connected(p) && get_user_userid(p) == userid)
			return p
	}
	tell(id, "That player has left.")
	return 0
}

public cmd_list(id)
{
	if (!id || !allowed(id, OA_LIST))
		return PLUGIN_HANDLED
	new map[32]
	get_mapname(map, charsmax(map))
	// The admin's role, whether the server has bots, and the map now.
	client_print(id, print_console, "[oa] begin %d %d %s", g_Role[id], get_cvar_pointer("yb_quota") ? 1 : 0, map)
	new line[OA_LIST_LINE + 1], entry[48]
	for (new p = 1; p <= MaxClients; p++) {
		if (!is_user_connected(p))
			continue
		formatex(entry, charsmax(entry), " %d:%d:%d:%d", p, get_user_userid(p), g_Role[p], is_user_bot(p) ? 1 : 0)
		flush_if_full(id, "p", line, entry)
	}
	flush(id, "p", line)
	new now = get_systime()
	for (new i = 0; i < g_MapCount; i++) {
		new at = played_at(g_Maps[i])
		formatex(entry, charsmax(entry), " %s:%d", g_Maps[i], equali(g_Maps[i], map) ? 0 : at ? max((now - at) / 60, 1) : -1)
		flush_if_full(id, "m", line, entry)
	}
	flush(id, "m", line)
	client_print(id, print_console, "[oa] end")
	return PLUGIN_HANDLED
}

flush_if_full(id, const kind[], line[], const entry[])
{
	if (oa_pack(line, entry))
		return
	flush(id, kind, line)
	oa_pack(line, entry)
}

flush(id, const kind[], line[])
{
	if (line[0])
		client_print(id, print_console, "[oa] %s%s", kind, line)
	line[0] = 0
}

public cmd_kick(id)
{
	new target = target_of(id, 1)
	if (!target || !allowed(id, OA_KICK, target))
		return PLUGIN_HANDLED
	new actor[NAME_LEN], name[NAME_LEN]
	actor_name(id, actor)
	get_user_name(target, name, charsmax(name))
	announce("%s kicked %s.", actor, name)
	server_cmd("kick #%d ^"Kicked by %s.^"", get_user_userid(target), actor)
	return PLUGIN_HANDLED
}

public cmd_ban(id)
{
	new target = target_of(id, 1)
	if (!target || !allowed(id, OA_BAN, target))
		return PLUGIN_HANDLED
	new text[16]
	read_argv(2, text, charsmax(text))
	new minutes = str_to_num(text)
	if (!oa_ban_allowed(id ? g_Role[id] : OA_NONE, minutes, id == 0)) {
		tell(id, "Moderators ban for a day at most.")
		return PLUGIN_HANDLED
	}
	if (is_user_bot(target)) {
		tell(id, "Bots can't be banned. Remove them instead.")
		return PLUGIN_HANDLED
	}
	new actor[NAME_LEN], name[NAME_LEN], match, value[HASH_LEN], length[48]
	actor_name(id, actor)
	get_user_name(target, name, charsmax(name))
	who(target, match, value)
	add_entry(E_BAN, OA_NONE, match, value, "", minutes ? get_systime() + minutes * 60 : 0, name, actor)
	save_entries()
	if (minutes) {
		duration_text(minutes, length, charsmax(length))
		format(length, charsmax(length), "for %s", length)
	} else {
		copy(length, charsmax(length), "until the host lifts it")
	}
	announce("%s banned %s %s.", actor, name, length)
	server_cmd("kick #%d ^"Banned %s by %s.^"", get_user_userid(target), length, actor)
	return PLUGIN_HANDLED
}

public cmd_slap(id)
{
	new target = target_of(id, 1)
	if (!target || !allowed(id, OA_SLAP, target))
		return PLUGIN_HANDLED
	if (!is_user_alive(target)) {
		tell(id, "Only the living can be slapped.")
		return PLUGIN_HANDLED
	}
	new actor[NAME_LEN], name[NAME_LEN]
	actor_name(id, actor)
	get_user_name(target, name, charsmax(name))
	user_slap(target, 5)
	announce("%s slapped %s.", actor, name)
	return PLUGIN_HANDLED
}

public cmd_slay(id)
{
	new target = target_of(id, 1)
	if (!target || !allowed(id, OA_SLAY, target))
		return PLUGIN_HANDLED
	if (!is_user_alive(target)) {
		tell(id, "Only the living can be slain.")
		return PLUGIN_HANDLED
	}
	new actor[NAME_LEN], name[NAME_LEN]
	actor_name(id, actor)
	get_user_name(target, name, charsmax(name))
	user_kill(target)
	announce("%s slew %s.", actor, name)
	return PLUGIN_HANDLED
}

public cmd_team(id)
{
	new target = target_of(id, 1)
	if (!target || !allowed(id, OA_TEAM, target))
		return PLUGIN_HANDLED
	new text[8], CsTeams:team, label[24]
	read_argv(2, text, charsmax(text))
	if (equali(text, "T")) {
		team = CS_TEAM_T
		copy(label, charsmax(label), "the terrorists")
	} else if (equali(text, "CT")) {
		team = CS_TEAM_CT
		copy(label, charsmax(label), "the counter-terrorists")
	} else if (equali(text, "SPEC")) {
		team = CS_TEAM_SPECTATOR
		copy(label, charsmax(label), "the spectators")
	} else {
		tell(id, "Move them to T, CT or SPEC.")
		return PLUGIN_HANDLED
	}
	if (cs_get_user_team(target) == team)
		return PLUGIN_HANDLED
	new actor[NAME_LEN], name[NAME_LEN]
	actor_name(id, actor)
	get_user_name(target, name, charsmax(name))
	// The living die first, as the game's own team change does.
	if (is_user_alive(target))
		user_silentkill(target)
	cs_set_user_team(target, team)
	announce("%s moved %s to %s.", actor, name, label)
	return PLUGIN_HANDLED
}

public cmd_map(id)
{
	if (!allowed(id, OA_MAP))
		return PLUGIN_HANDLED
	new map[32]
	read_argv(1, map, charsmax(map))
	if (!offered(map)) {
		tell(id, "There's no map called %s on this server.", map)
		return PLUGIN_HANDLED
	}
	new actor[NAME_LEN]
	actor_name(id, actor)
	announce("%s is changing the map to %s.", actor, map)
	change_to(map, 3.0)
	return PLUGIN_HANDLED
}

public cmd_vote(id)
{
	if (!allowed(id, OA_VOTE))
		return PLUGIN_HANDLED
	if (g_VoteMenu != -1) {
		tell(id, "A map vote is already on.")
		return PLUGIN_HANDLED
	}
	new map[32], current[32]
	get_mapname(current, charsmax(current))
	g_VoteCount = 0
	for (new i = 1; i < read_argc() && g_VoteCount < OA_VOTE_MAPS; i++) {
		read_argv(i, map, charsmax(map))
		if (offered(map) && !equali(map, current) && !on_vote(map))
			copy(g_VoteMaps[g_VoteCount++], 31, map)
	}
	// Without two maps of the admin's, the maps that haven't run for longest.
	if (g_VoteCount < 2)
		fill_vote(current)
	if (g_VoteCount < 2) {
		tell(id, "A vote needs two maps.")
		return PLUGIN_HANDLED
	}
	g_VoteMenu = menu_create("Next map?", "on_vote_pick")
	for (new i = 0; i < g_VoteCount; i++) {
		g_Votes[i] = 0
		menu_additem(g_VoteMenu, g_VoteMaps[i])
	}
	menu_setprop(g_VoteMenu, MPROP_EXIT, MEXIT_NEVER)
	for (new p = 1; p <= MaxClients; p++) {
		if (is_user_connected(p) && !is_user_bot(p))
			menu_display(p, g_VoteMenu, 0, OA_VOTE_TIME)
	}
	new actor[NAME_LEN]
	actor_name(id, actor)
	announce("%s started a map vote: %d seconds to pick.", actor, OA_VOTE_TIME)
	set_task(float(OA_VOTE_TIME), "end_vote", TASK_VOTE)
	return PLUGIN_HANDLED
}

// The map is on the server's map list: its game mode's maps, so a Zombie Plague map never runs on another mode. Without
// a list, any map the server has.
bool:offered(const map[])
{
	if (!is_map_valid(map))
		return false
	if (!g_MapCount)
		return true
	for (new i = 0; i < g_MapCount; i++)
		if (equali(g_Maps[i], map))
			return true
	return false
}

bool:on_vote(const map[])
{
	for (new i = 0; i < g_VoteCount; i++)
		if (equali(g_VoteMaps[i], map))
			return true
	return false
}

fill_vote(const current[])
{
	while (g_VoteCount < OA_VOTE_MAPS) {
		new best = -1, bestAt
		for (new i = 0; i < g_MapCount; i++) {
			if (equali(g_Maps[i], current) || on_vote(g_Maps[i]) || !is_map_valid(g_Maps[i]))
				continue
			new at = played_at(g_Maps[i])
			if (best < 0 || at < bestAt) {
				best = i
				bestAt = at
			}
		}
		if (best < 0)
			return
		copy(g_VoteMaps[g_VoteCount++], 31, g_Maps[best])
	}
}

public on_vote_pick(id, menu, item)
{
	if (item >= 0 && item < g_VoteCount && g_VoteMenu != -1) {
		g_Votes[item]++
		tell(id, "You voted for %s.", g_VoteMaps[item])
	}
	return PLUGIN_HANDLED
}

// Closes the vote menus and forgets the vote.
close_vote()
{
	for (new p = 1; p <= MaxClients; p++) {
		new menu, newmenu, page
		if (is_user_connected(p) && player_menu_info(p, menu, newmenu, page) && newmenu == g_VoteMenu)
			show_menu(p, 0, "^n", 1)
	}
	menu_destroy(g_VoteMenu)
	g_VoteMenu = -1
}

// Ends a running vote without a result.
cancel_vote()
{
	if (g_VoteMenu == -1)
		return
	remove_task(TASK_VOTE)
	close_vote()
}

public end_vote()
{
	close_vote()
	new winner = oa_vote_winner(g_Votes, g_VoteCount)
	if (winner < 0) {
		announce("No one voted, so the map stays.")
		return
	}
	announce("%s won the vote with %d of the votes. Changing the map...", g_VoteMaps[winner], g_Votes[winner])
	change_to(g_VoteMaps[winner], 5.0)
}

change_to(const map[], Float:delay)
{
	copy(g_ChangeTo, charsmax(g_ChangeTo), map)
	remove_task(TASK_CHANGE)
	set_task(delay, "do_change", TASK_CHANGE)
}

public do_change()
{
	server_cmd("changelevel %s", g_ChangeTo)
}

public cmd_restart(id)
{
	if (!allowed(id, OA_RESTART))
		return PLUGIN_HANDLED
	new actor[NAME_LEN]
	actor_name(id, actor)
	announce("%s restarted the round.", actor)
	server_cmd("sv_restart 1")
	return PLUGIN_HANDLED
}

public cmd_newgame(id)
{
	if (!allowed(id, OA_NEWGAME))
		return PLUGIN_HANDLED
	// A pending vote or vote-picked change would otherwise move the map out from under the fresh game.
	cancel_vote()
	remove_task(TASK_CHANGE)
	new actor[NAME_LEN]
	actor_name(id, actor)
	announce("%s started a new game.", actor)
	new ignored
	ExecuteForward(g_NewGameForward, ignored)
	// Frag16 Server's host matches this line to restart the map timer (server.ts, NEW_GAME_LINE).
	server_print("[Frag16] New game")
	server_cmd("sv_restart 1")
	return PLUGIN_HANDLED
}

public cmd_bots(id)
{
	if (!allowed(id, OA_BOTS))
		return PLUGIN_HANDLED
	new quota = get_cvar_pointer("yb_quota")
	if (!quota) {
		tell(id, "This server has no bots.")
		return PLUGIN_HANDLED
	}
	new text[8], actor[NAME_LEN], humans, bots
	read_argv(1, text, charsmax(text))
	actor_name(id, actor)
	for (new p = 1; p <= MaxClients; p++) {
		if (is_user_connected(p) && !is_user_hltv(p)) {
			if (is_user_bot(p)) bots++
			else humans++
		}
	}
	// In Frag16 Server's fill mode the quota counts people too: bots make up the rest.
	if (equali(text, "add")) {
		if (humans + bots >= MaxClients) {
			tell(id, "The server is full.")
			return PLUGIN_HANDLED
		}
		set_pcvar_num(quota, humans + bots + 1)
		announce("%s added a bot.", actor)
	} else if (equali(text, "remove")) {
		if (!bots) {
			tell(id, "There are no bots to remove.")
			return PLUGIN_HANDLED
		}
		set_pcvar_num(quota, humans + bots - 1)
		announce("%s removed a bot.", actor)
	} else if (equali(text, "kick")) {
		set_pcvar_num(quota, 0)
		announce("%s removed every bot.", actor)
	} else {
		tell(id, "Add, remove or kick bots.")
	}
	return PLUGIN_HANDLED
}

public cmd_grant(id)
{
	new target = target_of(id, 1)
	if (!target)
		return PLUGIN_HANDLED
	new text[16]
	read_argv(2, text, charsmax(text))
	new role = oa_role(text)
	if (!oa_may_grant(id ? g_Role[id] : OA_NONE, role, id == 0)) {
		tell(id, "You can't give that role.")
		return PLUGIN_HANDLED
	}
	if (is_user_bot(target)) {
		tell(id, "Bots can't be admins.")
		return PLUGIN_HANDLED
	}
	new actor[NAME_LEN], name[NAME_LEN]
	actor_name(id, actor)
	get_user_name(target, name, charsmax(name))
	if (id && g_Role[target] != OA_NONE) {
		tell(id, "%s already has a role.", name)
		return PLUGIN_HANDLED
	}
	if (g_Key[target][0]) {
		forget_admin(target)
		add_entry(E_ADMIN, role, M_KEY, g_Key[target], "", 0, name, actor)
		save_entries()
	} else {
		// A desktop client sends no secret: the role lasts until they leave.
		g_SessionRole[target] = role
		tell(id, "%s's game has no admin key, so this lasts until they leave. An invite code from Frag16 Server keeps it.", name)
	}
	waive_local(id, target, role)
	apply_role(target, max(role_of(target, ""), role))
	announce("%s made %s %s %s.", actor, name, role == OA_MODERATOR ? "a" : "an", OA_ROLE_NAMES[role])
	tell(target, "You're now %s %s on this server. Press F2 for the admin menu.", role == OA_MODERATOR ? "a" : "an", OA_ROLE_NAMES[role])
	return PLUGIN_HANDLED
}

public cmd_revoke(id)
{
	new target = target_of(id, 1)
	if (!target || !allowed(id, OA_REVOKE, target))
		return PLUGIN_HANDLED
	new actor[NAME_LEN], name[NAME_LEN]
	actor_name(id, actor)
	get_user_name(target, name, charsmax(name))
	forget_admin(target)
	save_entries()
	g_SessionRole[target] = OA_NONE
	waive_local(id, target, OA_NONE)
	apply_role(target, role_of(target, ""))
	announce("%s took away %s's admin role.", actor, name)
	return PLUGIN_HANDLED
}

// Someone gave a player on the server's own computer the role `role`, or none: one below admin holds for this visit.
waive_local(id, target, role)
{
	if (!g_Local[target] || !get_pcvar_num(g_LocalCvar))
		return
	g_LocalWaived[target] = role < OA_ADMIN
	if (g_LocalWaived[target])
		tell(id, "They play on the server's computer, so rejoining or a new map makes them an admin again. Settings > Admins > This computer stops that.")
}

// Removes the saved admin entries that recognise the player: by their key, or by their name with a password.
forget_admin(id)
{
	new name[NAME_LEN]
	get_user_name(id, name, charsmax(name))
	strtolower(name)
	for (new i = 0; i < ENTRIES; i++) {
		if (g_Type[i] == E_ADMIN && ((g_Match[i] == M_KEY && g_Key[id][0] && equal(g_Value[i], g_Key[id])) ||
		    (g_Match[i] == M_PASSWORD && equal(g_Value[i], name))))
			g_Type[i] = E_NONE
	}
}

public cmd_redeem(id)
{
	if (!id)
		return PLUGIN_HANDLED
	new typed[32]
	read_argv(1, typed, charsmax(typed))
	redeem(id, typed)
	return PLUGIN_HANDLED
}

// "/admin CODE" in chat. The line never shows, so no one else sees the code.
public cmd_say(id)
{
	new text[64]
	read_args(text, charsmax(text))
	remove_quotes(text)
	trim(text)
	if (equali(text, "/admin ", 7)) {
		redeem(id, text[7])
		return PLUGIN_HANDLED
	}
	if (equali(text, "/admin")) {
		tell(id, g_Role[id] ? "Press F2 for the admin menu." : "Got an invite code? Type /admin and the code.")
		return PLUGIN_HANDLED
	}
	return PLUGIN_CONTINUE
}

redeem(id, const typed[])
{
	new Float:now = get_gametime()
	if (now - g_LastTry[id] < 2.0) {
		tell(id, "Wait a moment before trying another code.")
		return
	}
	g_LastTry[id] = now
	new code[16], hashed[HASH_LEN]
	oa_code(typed, code, charsmax(code))
	hash_string(code, Hash_Sha256, hashed, charsmax(hashed))
	new invite = -1, seconds = get_systime()
	for (new i = 0; i < ENTRIES; i++) {
		if (g_Type[i] == E_INVITE && equal(g_Value[i], hashed) && (!g_Until[i] || g_Until[i] > seconds)) {
			invite = i
			break
		}
	}
	if (invite < 0) {
		tell(id, "That code doesn't work. A code works once, and only for a few minutes.")
		return
	}
	new role = g_ERole[invite], by[NAME_LEN], name[NAME_LEN]
	copy(by, charsmax(by), g_By[invite])
	g_Type[invite] = E_NONE
	get_user_name(id, name, charsmax(name))
	if (!g_Key[id][0]) {
		// A desktop client: give it a secret, and say how to keep it.
		new secret[23]
		make_secret(secret, charsmax(secret))
		client_cmd(id, "setinfo _oa %s", secret)
		hash_string(secret, Hash_Sha256, g_Key[id], HASH_LEN - 1)
		client_print(id, print_console, "To stay an admin on this server, put this line in your game's config: setinfo _oa %s", secret)
	}
	forget_admin(id)
	add_entry(E_ADMIN, role, M_KEY, g_Key[id], "", 0, name, by)
	save_entries()
	apply_role(id, max(role_of(id, ""), role))
	announce("%s joined the admins as %s %s.", name, role == OA_MODERATOR ? "a" : "an", OA_ROLE_NAMES[role])
	tell(id, "Press F2 for the admin menu.")
}

make_secret(secret[], len)
{
	static const chars[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
	for (new i = 0; i < len; i++)
		secret[i] = chars[random_num(0, sizeof(chars) - 2)]
	secret[len] = 0
}

// oa_invite <code> <role> <minutes>: Frag16 Server made an invite code.
public srv_invite()
{
	new typed[32], text[16], code[16], hashed[HASH_LEN]
	read_argv(1, typed, charsmax(typed))
	read_argv(2, text, charsmax(text))
	new role = oa_role(text)
	read_argv(3, text, charsmax(text))
	new minutes = str_to_num(text)
	if (oa_code(typed, code, charsmax(code)) < 4 || role < OA_MODERATOR || minutes <= 0) {
		server_print("[Frag16] Usage: oa_invite <code> <moderator|admin|owner> <minutes>")
		return PLUGIN_HANDLED
	}
	hash_string(code, Hash_Sha256, hashed, charsmax(hashed))
	add_entry(E_INVITE, role, M_CODE, hashed, "", get_systime() + minutes * 60, "", "Frag16 Server")
	save_entries()
	server_print("[Frag16] Invite code ready")
	return PLUGIN_HANDLED
}

// oa_remove <id>: Frag16 Server removed an admin, invite or ban.
public srv_remove()
{
	new text[16]
	read_argv(1, text, charsmax(text))
	new id = str_to_num(text)
	for (new i = 0; i < ENTRIES; i++) {
		if (g_Type[i] != E_NONE && g_Id[i] == id)
			g_Type[i] = E_NONE
	}
	save_entries()
	refresh_all()
	return PLUGIN_HANDLED
}

// oa_password <name> <sha256 of the password> <role>: Frag16 Server added an admin who signs in by name and password.
public srv_password()
{
	new name[NAME_LEN], hashed[HASH_LEN], text[16]
	read_argv(1, name, charsmax(name))
	read_argv(2, hashed, charsmax(hashed))
	read_argv(3, text, charsmax(text))
	new role = oa_role(text)
	if (!name[0] || strlen(hashed) != 64 || role < OA_MODERATOR) {
		server_print("[Frag16] Usage: oa_password <name> <sha256> <moderator|admin|owner>")
		return PLUGIN_HANDLED
	}
	new lower[NAME_LEN]
	copy(lower, charsmax(lower), name)
	strtolower(lower)
	for (new i = 0; i < ENTRIES; i++) {
		if (g_Type[i] == E_ADMIN && g_Match[i] == M_PASSWORD && equal(g_Value[i], lower))
			g_Type[i] = E_NONE
	}
	strtolower(hashed)
	add_entry(E_ADMIN, role, M_PASSWORD, lower, hashed, 0, name, "Frag16 Server")
	save_entries()
	refresh_all()
	return PLUGIN_HANDLED
}

// Whether the player connected from the server's own computer (data/frag16_hosts.ini, written by the desktop app only;
// without it no one is local). A web player comes through the play page's bridge from 127.0.0.1, so one whose port the
// bridge lists (data/frag16_bridge.ini) is local only when the bridge says their browser is.
bool:is_local(id)
{
	new address[32], ip[32], port, path[128], line[64]
	get_user_ip(id, address, charsmax(address), 0)
	oa_split_address(address, ip, charsmax(ip), port)
	new bool:ownIp = oa_loopback(ip)
	get_datadir(path, charsmax(path))
	add(path, charsmax(path), "/frag16_hosts.ini")
	new file = fopen(path, "rt")
	if (!file)
		return false
	while (!ownIp && fgets(file, line, charsmax(line))) {
		trim(line)
		ownIp = line[0] && line[0] != ';' && equal(line, ip)
	}
	fclose(file)
	if (!ownIp)
		return false
	new bool:bridged = false, bool:bridgeHost = false, listed[16], host[8]
	get_datadir(path, charsmax(path))
	add(path, charsmax(path), "/frag16_bridge.ini")
	file = fopen(path, "rt")
	if (file) {
		while (fgets(file, line, charsmax(line))) {
			trim(line)
			if (!line[0] || line[0] == ';' || parse(line, listed, charsmax(listed), host, charsmax(host)) != 2)
				continue
			if (str_to_num(listed) == port) {
				bridged = true
				bridgeHost = str_to_num(host) == 1
			}
		}
		fclose(file)
	}
	return oa_local(ownIp, bridged, bridgeHost)
}

// oa_local <0|1>: Frag16 Server turned "players on this computer are admins" off or on while the server runs.
public srv_local()
{
	new text[8]
	read_argv(1, text, charsmax(text))
	if (!text[0]) {
		server_print("[Frag16] Usage: oa_local <0|1>")
		return PLUGIN_HANDLED
	}
	new bool:enabled = str_to_num(text) != 0
	set_pcvar_num(g_LocalCvar, enabled ? 1 : 0)
	// Players who joined before Frag16 Server wrote this computer's addresses, or wrote them anew, are looked up again.
	for (new p = 1; enabled && p <= MaxClients; p++) {
		if (!is_user_connected(p) || is_user_bot(p))
			continue
		g_Local[p] = is_local(p)
		g_LocalWaived[p] = false
	}
	refresh_all()
	players_changed()
	return PLUGIN_HANDLED
}

refresh_all()
{
	for (new p = 1; p <= MaxClients; p++) {
		if (is_user_connected(p) && !is_user_bot(p))
			apply_role(p, role_of(p, ""))
	}
}

// ---- To players ----

tell(id, const text[], any:...)
{
	new message[192]
	vformat(message, charsmax(message), text, 3)
	if (id) client_print_color(id, print_team_default, "^4[Admin]^1 %s", message)
	else server_print("[Frag16] %s", message)
}

// To everyone, and Frag16 Server's console.
announce(const text[], any:...)
{
	new message[192]
	vformat(message, charsmax(message), text, 2)
	client_print_color(0, print_team_default, "^4[Admin]^1 %s", message)
	server_print("[Frag16] Admin: %s", message)
}

actor_name(id, name[NAME_LEN])
{
	if (id) get_user_name(id, name, NAME_LEN - 1)
	else copy(name, NAME_LEN - 1, "The host")
	// It goes in kick reasons, between quotes on the server's command line.
	replace_string(name, NAME_LEN - 1, "^"", "'")
	replace_string(name, NAME_LEN - 1, "^n", " ")
	replace_string(name, NAME_LEN - 1, "^r", " ")
}

// "30 minutes", "2 hours", "1 day", "1 week".
duration_text(minutes, text[], len)
{
	if (minutes % 10080 == 0) formatex(text, len, "%d week%s", minutes / 10080, minutes == 10080 ? "" : "s")
	else if (minutes % 1440 == 0) formatex(text, len, "%d day%s", minutes / 1440, minutes == 1440 ? "" : "s")
	else if (minutes % 60 == 0) formatex(text, len, "%d hour%s", minutes / 60, minutes == 60 ? "" : "s")
	else formatex(text, len, "%d minute%s", minutes, minutes == 1 ? "" : "s")
}

// The engine drops messages to a player who is still loading, without telling us, so what send_roles sent by then may be
// lost. The game sends ResetHUD once it runs the player's first move, which needs a loaded client, and at each spawn:
// what they were sent before counts as not sent, and send_roles sends it again.
public reset_hud(id)
{
	forget_sent(id)
}

forget_sent(id)
{
	g_SentRole[id] = -1
	g_SentBadges[id][0] = g_SentBadges[id][1] = -1
}

// Each second, each human's role when it changed or their HUD was reset, for their HUD.
public send_roles()
{
	send_badges(0)
	for (new p = 1; p <= MaxClients; p++) {
		if (!is_user_connected(p) || is_user_bot(p) || g_SentRole[p] == g_Role[p])
			continue
		g_SentRole[p] = g_Role[p]
		frag16_send_slot(p, g_MsgStatusValue, OA_SLOT, g_Role[p])
	}
}

// Only the public badge goes to everyone. The exact role and the command bar's lists stay private.
send_badges(leaving)
{
	new masks[2]
	for (new p = 1; p <= MaxClients; p++) {
		if (p != leaving && is_user_connected(p) && !is_user_bot(p))
			masks[(p - 1) / 16] |= oa_badge_bit(p, g_Role[p])
	}
	for (new p = 1; p <= MaxClients; p++) {
		if (p == leaving || !is_user_connected(p) || is_user_bot(p))
			continue
		for (new half = 0; half < 2; half++) {
			if (g_SentBadges[p][half] == masks[half])
				continue
			g_SentBadges[p][half] = masks[half]
			frag16_send_slot(p, g_MsgStatusValue, OA_BADGES + half, masks[half])
		}
	}
}

// Each second, players with a role count as just having moved. ReGameDLL kicks a player as idle once the game time since
// their last movement (CBasePlayer::m_fLastMovement) passes its limit (two rounds, or mp_autokick_timeout), and has no
// setting that spares admins.
public keep_staff()
{
	new Float:now = get_gametime()
	for (new p = 1; p <= MaxClients; p++) {
		if (is_user_connected(p) && oa_never_idle(g_Role[p]))
			set_ent_data_float(p, "CBasePlayer", "m_fLastMovement", now)
	}
}

// ---- Files ----

entries_file(path[], len)
{
	get_datadir(path, len)
	add(path, len, "/frag16_admins.ini")
}

add_entry(type, role, match, const value[], const secret[], until, const name[], const by[])
{
	new slot = -1
	for (new i = 0; i < ENTRIES; i++) {
		if (g_Type[i] == E_NONE) {
			slot = i
			break
		}
	}
	// Full: the oldest ban gives way.
	if (slot < 0) {
		for (new i = 0; i < ENTRIES && slot < 0; i++)
			if (g_Type[i] == E_BAN)
				slot = i
		if (slot < 0)
			return
	}
	g_Type[slot] = type
	g_Id[slot] = g_NextId++
	g_ERole[slot] = role
	g_Match[slot] = match
	copy(g_Value[slot], HASH_LEN - 1, value)
	copy(g_Secret[slot], HASH_LEN - 1, secret)
	g_Until[slot] = until
	copy(g_EName[slot], NAME_LEN - 1, name)
	replace_string(g_EName[slot], NAME_LEN - 1, "^"", "'")
	copy(g_By[slot], NAME_LEN - 1, by)
	replace_string(g_By[slot], NAME_LEN - 1, "^"", "'")
}

load_entries()
{
	new path[128], line[384], fields[9][HASH_LEN]
	entries_file(path, charsmax(path))
	new file = fopen(path, "rt")
	if (!file)
		return
	new now = get_systime(), slot = 0
	while (fgets(file, line, charsmax(line)) && slot < ENTRIES) {
		trim(line)
		if (!line[0] || line[0] == ';')
			continue
		if (parse(line, fields[0], HASH_LEN - 1, fields[1], HASH_LEN - 1, fields[2], HASH_LEN - 1, fields[3], HASH_LEN - 1,
		          fields[4], HASH_LEN - 1, fields[5], HASH_LEN - 1, fields[6], HASH_LEN - 1, fields[7], HASH_LEN - 1,
		          fields[8], HASH_LEN - 1) != 9)
			continue
		new type = name_index(TYPE_NAMES, sizeof(TYPE_NAMES), fields[0]), match = name_index(MATCH_NAMES, sizeof(MATCH_NAMES), fields[3])
		new until = str_to_num(fields[6]), role = max(oa_role(fields[2]), OA_NONE)
		if (type <= E_NONE || match < 0 || (until && until <= now) || (type != E_BAN && role == OA_NONE))
			continue
		g_Type[slot] = type
		g_Id[slot] = str_to_num(fields[1])
		g_ERole[slot] = role
		g_Match[slot] = match
		copy(g_Value[slot], HASH_LEN - 1, fields[4])
		copy(g_Secret[slot], HASH_LEN - 1, fields[5])
		g_Until[slot] = until
		copy(g_EName[slot], NAME_LEN - 1, fields[7])
		copy(g_By[slot], NAME_LEN - 1, fields[8])
		g_NextId = max(g_NextId, g_Id[slot] + 1)
		slot++
	}
	fclose(file)
}

name_index(const names[][], count, const name[])
{
	for (new i = 0; i < count; i++)
		if (names[i][0] && equali(names[i], name))
			return i
	return -1
}

save_entries()
{
	new path[128]
	entries_file(path, charsmax(path))
	new file = fopen(path, "wt")
	if (!file)
		return
	fputs(file, "; Frag16 Server's admins, invite codes and bans: Frag16 Server writes this while the server is stopped, the frag16_admin plugin while it runs.^n")
	fputs(file, "; type, id, role, matched by, value, password hash, until (Unix time, 0 for ever), name, made by^n")
	new now = get_systime()
	for (new i = 0; i < ENTRIES; i++) {
		if (g_Type[i] == E_NONE || (g_Until[i] && g_Until[i] <= now))
			continue
		fprintf(file, "^"%s^" ^"%d^" ^"%s^" ^"%s^" ^"%s^" ^"%s^" ^"%d^" ^"%s^" ^"%s^"^n", TYPE_NAMES[g_Type[i]], g_Id[i],
			OA_ROLE_NAMES[g_ERole[i]], MATCH_NAMES[g_Match[i]], g_Value[i], g_Secret[i], g_Until[i], g_EName[i], g_By[i])
	}
	fclose(file)
}

// Invites and bans that ran out leave the file.
public expire()
{
	new now = get_systime(), bool:changed = false
	for (new i = 0; i < ENTRIES; i++) {
		if (g_Type[i] != E_NONE && g_Until[i] && g_Until[i] <= now) {
			g_Type[i] = E_NONE
			changed = true
		}
	}
	if (changed)
		save_entries()
}

players_changed()
{
	remove_task(TASK_PLAYERS)
	set_task(0.5, "write_players", TASK_PLAYERS)
}

// For Frag16 Server's Players tab: each player's user ID, role, whether a bot, and name.
public write_players()
{
	new path[128], name[NAME_LEN]
	get_datadir(path, charsmax(path))
	add(path, charsmax(path), "/frag16_players.ini")
	new file = fopen(path, "wt")
	if (!file)
		return
	for (new p = 1; p <= MaxClients; p++) {
		if (!is_user_connected(p))
			continue
		get_user_name(p, name, charsmax(name))
		replace_string(name, charsmax(name), "^"", "'")
		fprintf(file, "^"%d^" ^"%d^" ^"%d^" ^"%s^"^n", get_user_userid(p), g_Role[p], is_user_bot(p) ? 1 : 0, name)
	}
	fclose(file)
}

// The server's maps, from Frag16 Server's list (those it has), and when each last ran. The map now is marked as played
// now.
load_maps()
{
	new path[128], line[64], at[16], map[32], current[32]
	get_datadir(path, charsmax(path))
	add(path, charsmax(path), "/frag16_maplist.ini")
	new file = fopen(path, "rt")
	if (file) {
		while (fgets(file, line, charsmax(line)) && g_MapCount < MAPS) {
			trim(line)
			if (line[0] && line[0] != ';' && is_map_valid(line))
				copy(g_Maps[g_MapCount++], 31, line)
		}
		fclose(file)
	}
	get_datadir(path, charsmax(path))
	add(path, charsmax(path), "/frag16_maps.ini")
	file = fopen(path, "rt")
	if (file) {
		while (fgets(file, line, charsmax(line)) && g_PlayedCount < MAPS) {
			trim(line)
			if (parse(line, map, charsmax(map), at, charsmax(at)) == 2) {
				copy(g_PlayedMap[g_PlayedCount], 31, map)
				g_PlayedAt[g_PlayedCount++] = str_to_num(at)
			}
		}
		fclose(file)
	}
	get_mapname(current, charsmax(current))
	set_played(current, get_systime())
	file = fopen(path, "wt")
	if (!file)
		return
	for (new i = 0; i < g_PlayedCount; i++)
		fprintf(file, "^"%s^" ^"%d^"^n", g_PlayedMap[i], g_PlayedAt[i])
	fclose(file)
}

played_at(const map[])
{
	for (new i = 0; i < g_PlayedCount; i++)
		if (equali(g_PlayedMap[i], map))
			return g_PlayedAt[i]
	return 0
}

set_played(const map[], at)
{
	for (new i = 0; i < g_PlayedCount; i++) {
		if (equali(g_PlayedMap[i], map)) {
			g_PlayedAt[i] = at
			return
		}
	}
	if (g_PlayedCount < MAPS) {
		copy(g_PlayedMap[g_PlayedCount], 31, map)
		g_PlayedAt[g_PlayedCount++] = at
	}
}
