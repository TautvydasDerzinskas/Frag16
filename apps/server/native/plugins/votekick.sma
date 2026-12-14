// Vote kick, modelled on LAN Vote Kick from andygruber/retro-lan, with Frag16 Server's rules (votekick.inc has the
// numbers):
//   - only the dead start one, from the web HUD's button (or K), the console command votekick or /votekick in chat;
//   - the starter needs 5 kills, and may start one every 5 minutes; one vote runs at a time on the server;
//   - they pick a human teammate who isn't an admin (ADMIN_IMMUNITY);
//   - the team's other humans vote for 30 seconds with 1 (yes) or 2 (no), the starter counting as yes;
//   - it passes with 60% of the voters and at least 2 yes: the player is kicked and kept out for 5 minutes.
// Players are told apart by their browser's secret, else Xash3D's ID, else their name (vk_key), never their address:
// web players all come from one, the host's bridge or frag16.com's relay.
// Waits and kicks outlive a map change in data/votekick.ini. Each player's state goes to them as StatusValue slots
// (VK_SLOT_STATE), which only the web HUD reads.
#include <amxmodx>
#include <amxmisc>
#include "votekick.inc"

#define TASK_END 51300
#define RECORDS 64
// "key " and a SHA-256 in hex, the longest key vk_key writes.
#define KEY_LEN 72
// The kinds of record kept: a player voted off, and a player waiting to start another vote.
#define KIND_KICKED 1
#define KIND_WAIT 2
#define HELP "- while dead, asks your team to vote a teammate off"

new g_MsgStatusValue
// The state and value each player was last sent; a state of -1 for none yet.
new g_SentState[MAX_PLAYERS + 1] = { -1, ... }
new g_SentValue[MAX_PLAYERS + 1]

// The vote running: whom it is about, by index and user ID, the team it is on, its voters and their votes.
new bool:g_Running
new g_Target
new g_TargetUserId
new g_TargetName[MAX_NAME_LENGTH]
new g_Team
new g_Voters
new g_Yes
new g_No
new bool:g_Voter[MAX_PLAYERS + 1]
new bool:g_Voted[MAX_PLAYERS + 1]
new g_VoteMenu = -1

new g_RecordKind[RECORDS]
new g_RecordKey[RECORDS][KEY_LEN]
new g_RecordUntil[RECORDS]

public plugin_init()
{
	register_plugin("Vote kick", "1.0", "Frag16 Server")
	// Open to all and listed in amx_help; 0 keeps them out of the flag manager's cmdaccess.ini.
	register_clcmd("votekick", "cmd_votekick", ADMIN_ALL, HELP, 0)
	register_clcmd("say /votekick", "cmd_votekick", ADMIN_ALL, HELP, 0)
	register_clcmd("say_team /votekick", "cmd_votekick", ADMIN_ALL, HELP, 0)
	g_MsgStatusValue = get_user_msgid("StatusValue")
	load_records()
	set_task(1.0, "send_states", _, _, _, "b")
}

public plugin_end()
{
	save_records()
}

public client_putinserver(id)
{
	g_SentState[id] = -1
}

// A player voted off comes back only once their time is up.
public client_authorized(id)
{
	if (is_user_bot(id) || is_user_hltv(id))
		return
	new key[KEY_LEN]
	key_of(id, key, charsmax(key))
	new left = until_of(KIND_KICKED, key) - get_systime()
	if (left > 0)
		server_cmd("kick #%d ^"Your team voted you off. You can come back in %d:%02d.^"", get_user_userid(id), left / 60, left % 60)
}

public client_disconnected(id)
{
	g_SentState[id] = -1
	if (!g_Running)
		return
	if (id == g_Target) {
		team_say("^4%s^1 left, so the vote to kick them is over.", g_TargetName)
		stop_vote()
	} else if (g_Voter[id] && !g_Voted[id]) {
		// One who leaves before voting no longer counts.
		g_Voter[id] = false
		g_Voters--
		decide_early()
	}
}

public cmd_votekick(id)
{
	if (!refused(id))
		show_targets(id)
	return PLUGIN_HANDLED
}

// Tells the player why they can't start a vote kick now; false when they can.
bool:refused(id)
{
	if (is_user_bot(id) || is_user_hltv(id))
		return true
	new value
	switch (state_of(id, value)) {
		case VK_READY: return false
		case VK_HIDDEN: {
			if (is_user_alive(id))
				say_to(id, "You can start a vote kick once you're dead.")
			else
				say_to(id, "Join a team to start a vote kick.")
		}
		case VK_RUNNING: say_to(id, "A vote kick is running already.")
		case VK_KILLS: {
			if (value == 1)
				say_to(id, "You need 1 more kill to start a vote kick.")
			else
				say_to(id, "You need %d more kills to start a vote kick.", value)
		}
		case VK_WAIT: say_to(id, "You can start another vote kick in %d:%02d.", value / 60, value % 60)
		case VK_TEAM: {
			if (value)
				say_to(id, "A vote kick needs %d players on your team.", value)
			else
				say_to(id, "No one on your team can be voted off.")
		}
	}
	return true
}

state_of(id, &value)
{
	new team = get_user_team(id)
	new humans, targets
	count_team(id, team, humans, targets)
	new key[KEY_LEN]
	key_of(id, key, charsmax(key))
	new wait = max(until_of(KIND_WAIT, key) - get_systime(), 0)
	return vk_state(team == 1 || team == 2, bool:is_user_alive(id), get_user_frags(id), wait, g_Running, humans, targets, value)
}

// The humans on a team, and those of them other than `id` who can be voted off.
count_team(id, team, &humans, &targets)
{
	humans = 0
	targets = 0
	for (new p = 1; p <= MaxClients; p++) {
		if (!is_human(p) || get_user_team(p) != team)
			continue
		humans++
		if (p != id && !access(p, ADMIN_IMMUNITY))
			targets++
	}
}

bool:is_human(id)
{
	return is_user_connected(id) && !is_user_bot(id) && !is_user_hltv(id)
}

show_targets(id)
{
	new menu = menu_create("Vote kick: who should go?", "target_chosen")
	new team = get_user_team(id), name[MAX_NAME_LENGTH], info[12]
	for (new p = 1; p <= MaxClients; p++) {
		if (p == id || !is_human(p) || get_user_team(p) != team || access(p, ADMIN_IMMUNITY))
			continue
		get_user_name(p, name, charsmax(name))
		num_to_str(get_user_userid(p), info, charsmax(info))
		menu_additem(menu, name, info)
	}
	menu_setprop(menu, MPROP_EXITNAME, "Cancel")
	menu_display(id, menu)
}

public target_chosen(id, menu, item)
{
	if (item < 0) {
		menu_destroy(menu)
		return PLUGIN_HANDLED
	}
	new info[12], access_, callback
	menu_item_getinfo(menu, item, access_, info, charsmax(info), _, _, callback)
	menu_destroy(menu)
	// Things may have changed while the menu was open.
	if (refused(id))
		return PLUGIN_HANDLED
	new target = find_player("k", str_to_num(info))
	if (!target || !is_human(target) || get_user_team(target) != get_user_team(id) || access(target, ADMIN_IMMUNITY)) {
		say_to(id, "That player can't be voted off now.")
		return PLUGIN_HANDLED
	}
	start_vote(id, target)
	return PLUGIN_HANDLED
}

start_vote(starter, target)
{
	g_Running = true
	g_Target = target
	g_TargetUserId = get_user_userid(target)
	get_user_name(target, g_TargetName, charsmax(g_TargetName))
	g_Team = get_user_team(starter)
	g_Voters = 0
	g_Yes = 1
	g_No = 0
	for (new p = 1; p <= MaxClients; p++) {
		g_Voter[p] = p != target && is_human(p) && get_user_team(p) == g_Team
		g_Voted[p] = p == starter
		if (g_Voter[p])
			g_Voters++
	}
	new key[KEY_LEN]
	key_of(starter, key, charsmax(key))
	remember(KIND_WAIT, key, get_systime() + VK_COOLDOWN)
	save_records()

	new title[96], starterName[MAX_NAME_LENGTH]
	formatex(title, charsmax(title), "Kick %s off the team?", g_TargetName)
	g_VoteMenu = menu_create(title, "vote_chosen")
	menu_additem(g_VoteMenu, "Yes")
	menu_additem(g_VoteMenu, "No")
	menu_setprop(g_VoteMenu, MPROP_EXIT, MEXIT_NEVER)
	for (new p = 1; p <= MaxClients; p++) {
		if (g_Voter[p] && !g_Voted[p])
			menu_display(p, g_VoteMenu, 0, VK_VOTE_TIME)
	}
	get_user_name(starter, starterName, charsmax(starterName))
	team_say("^4%s^1 wants ^4%s^1 off the team. Vote with 1 (yes) or 2 (no) within %d seconds.", starterName, g_TargetName, VK_VOTE_TIME)
	set_task(float(VK_VOTE_TIME), "end_vote", TASK_END)
	decide_early()
}

public vote_chosen(id, menu, item)
{
	if (item < 0 || !g_Running || menu != g_VoteMenu || !g_Voter[id] || g_Voted[id])
		return PLUGIN_HANDLED
	g_Voted[id] = true
	if (item == 0)
		g_Yes++
	else
		g_No++
	decide_early()
	return PLUGIN_HANDLED
}

// Ends the vote at once when the votes still to come can't change how it ends.
decide_early()
{
	if (g_Running && vk_outcome(g_Yes, g_No, g_Voters, false) != 0) {
		remove_task(TASK_END)
		set_task(0.1, "end_vote", TASK_END)
	}
}

public end_vote()
{
	if (!g_Running)
		return
	new bool:passed = vk_outcome(g_Yes, g_No, g_Voters, true) > 0
	new target = find_player("k", g_TargetUserId)
	if (passed && target) {
		team_say("^4%s^1 was voted off the team (%d of %d voted yes).", g_TargetName, g_Yes, g_Voters)
		new key[KEY_LEN]
		key_of(target, key, charsmax(key))
		remember(KIND_KICKED, key, get_systime() + VK_BAN_TIME)
		save_records()
		server_cmd("kick #%d ^"Your team voted you off. You can come back in %d minutes.^"", g_TargetUserId, VK_BAN_TIME / 60)
	} else {
		team_say("The vote to kick ^4%s^1 failed (%d of %d voted yes, %d needed).", g_TargetName, g_Yes, g_Voters, vk_needed(g_Voters))
	}
	stop_vote()
}

// Ends the vote and takes its menu off every screen.
stop_vote()
{
	g_Running = false
	remove_task(TASK_END)
	if (g_VoteMenu == -1)
		return
	new old, shown
	for (new p = 1; p <= MaxClients; p++) {
		if (!is_user_connected(p))
			continue
		player_menu_info(p, old, shown)
		if (shown == g_VoteMenu)
			show_menu(p, 0, "^n", 1)
	}
	menu_destroy(g_VoteMenu)
	g_VoteMenu = -1
}

// Each second, sends each human their state when it changed. A wait counts down on the HUD, so only its start is sent.
public send_states()
{
	for (new p = 1; p <= MaxClients; p++) {
		if (!is_human(p))
			continue
		new value, vkState = state_of(p, value)
		if (g_SentState[p] == vkState && (vkState == VK_WAIT || g_SentValue[p] == value))
			continue
		g_SentState[p] = vkState
		g_SentValue[p] = value
		send_slot(p, VK_SLOT_VALUE, value)
		send_slot(p, VK_SLOT_STATE, vkState)
	}
}

send_slot(id, slot, value)
{
	message_begin(MSG_ONE, g_MsgStatusValue, _, id)
	write_byte(slot)
	write_short(value)
	message_end()
}

say_to(id, const text[], any:...)
{
	new message[192]
	vformat(message, charsmax(message), text, 3)
	client_print_color(id, print_team_default, "^4[Vote kick]^1 %s", message)
}

// To every human on the vote's team.
team_say(const text[], any:...)
{
	new message[192]
	vformat(message, charsmax(message), text, 2)
	for (new p = 1; p <= MaxClients; p++) {
		if (is_human(p) && get_user_team(p) == g_Team)
			client_print_color(p, print_team_default, "^4[Vote kick]^1 %s", message)
	}
}

key_of(id, key[], len)
{
	new secret[64], hashed[65], authid[64], name[MAX_NAME_LENGTH]
	get_user_info(id, "_oa", secret, charsmax(secret))
	if (secret[0])
		hash_string(secret, Hash_Sha256, hashed, charsmax(hashed))
	get_user_authid(id, authid, charsmax(authid))
	get_user_name(id, name, charsmax(name))
	vk_key(hashed, authid, name, key, len)
}

// When a record runs out (seconds, get_systime), or 0 for none.
until_of(kind, const key[])
{
	for (new i = 0; i < RECORDS; i++) {
		if (g_RecordKind[i] == kind && equal(g_RecordKey[i], key))
			return g_RecordUntil[i]
	}
	return 0
}

// Keeps a record in its old place, else in a free or spent one, else in place of the one that runs out first.
remember(kind, const key[], until)
{
	new now = get_systime(), slot = -1
	for (new i = 0; i < RECORDS && slot < 0; i++) {
		if (g_RecordKind[i] == kind && equal(g_RecordKey[i], key))
			slot = i
	}
	for (new i = 0; i < RECORDS && slot < 0; i++) {
		if (g_RecordUntil[i] <= now)
			slot = i
	}
	if (slot < 0) {
		slot = 0
		for (new i = 1; i < RECORDS; i++) {
			if (g_RecordUntil[i] < g_RecordUntil[slot])
				slot = i
		}
	}
	g_RecordKind[slot] = kind
	copy(g_RecordKey[slot], KEY_LEN - 1, key)
	g_RecordUntil[slot] = until
}

records_file(path[], len)
{
	get_datadir(path, len)
	add(path, len, "/votekick.ini")
}

// One line per record: when it runs out, its kind and its key in quotes.
load_records()
{
	new path[128], line[128], until[16], kind[4], key[KEY_LEN]
	records_file(path, charsmax(path))
	new file = fopen(path, "rt")
	if (!file)
		return
	new now = get_systime()
	while (fgets(file, line, charsmax(line))) {
		trim(line)
		if (parse(line, until, charsmax(until), kind, charsmax(kind), key, charsmax(key)) == 3 && str_to_num(until) > now)
			remember(str_to_num(kind), key, str_to_num(until))
	}
	fclose(file)
}

save_records()
{
	new path[128]
	records_file(path, charsmax(path))
	new file = fopen(path, "wt")
	if (!file)
		return
	new now = get_systime()
	for (new i = 0; i < RECORDS; i++) {
		if (g_RecordKind[i] && g_RecordUntil[i] > now)
			fprintf(file, "%d %d ^"%s^"^n", g_RecordUntil[i], g_RecordKind[i], g_RecordKey[i])
	}
	fclose(file)
}
