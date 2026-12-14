// High ping kicker: players whose ping stays above the server's limit are warned in chat, then kicked. Frag16 Server's
// own, doing what High Ping Kicker + ColorChat (amxx.pl, topic 46067) does, with its numbers as cvars and AMX Mod X's
// own colour chat. ping_kicker.inc has the rules and their defaults:
//   - every frag16_ping_interval seconds (10) each human's ping and packet loss are read;
//   - above frag16_maxping (200 ms), or above frag16_maxloss percent of packets lost when that is set (0, no limit, by
//     default), they are warned in chat, with the seconds left;
//   - frag16_ping_checks (4) checks in a row above the limits kick them; one check within them starts the count again;
//   - admins and moderators (ADMIN_IMMUNITY), bots and HLTV are never checked, nor anyone in their first 30 seconds
//     after joining or a map change, while pings jump as the map loads.
// Messages say "percent" rather than "%", so no client can take it for the start of a format code.
#include <amxmodx>
#include <amxmisc>
#include "ping_kicker.inc"

#define TASK_CHECK 51400

new g_MaxPing
new g_MaxLoss
new g_Checks
new g_Interval
// Each player's checks in a row above the limits.
new g_Strikes[MAX_PLAYERS + 1]

public plugin_init()
{
	register_plugin("High ping kicker", "1.1", "Frag16 Server")
	g_MaxPing = create_cvar("frag16_maxping", fmt("%d", HP_MAX_PING), FCVAR_NONE, "The highest ping, in milliseconds, players may keep.", true, 50.0, true, 1000.0)
	g_MaxLoss = create_cvar("frag16_maxloss", fmt("%d", HP_MAX_LOSS), FCVAR_NONE, "The most packet loss, in percent, players may keep; 0 for no limit.", true, 0.0, true, 100.0)
	g_Checks = create_cvar("frag16_ping_checks", fmt("%d", HP_CHECKS), FCVAR_NONE, "Checks in a row above the limits that kick a player.", true, 1.0, true, 20.0)
	g_Interval = create_cvar("frag16_ping_interval", fmt("%d", HP_INTERVAL), FCVAR_NONE, "Seconds between ping checks.", true, 5.0, true, 60.0)
	server_print("[Frag16] High ping kicker ready")
}

// The first check waits for amxx.cfg, which may set the interval.
public plugin_cfg()
{
	set_task(float(get_pcvar_num(g_Interval)), "check_pings", TASK_CHECK)
}

public client_putinserver(id)
{
	g_Strikes[id] = 0
}

public client_disconnected(id)
{
	g_Strikes[id] = 0
}

public check_pings()
{
	new maxPing = get_pcvar_num(g_MaxPing), maxLoss = get_pcvar_num(g_MaxLoss)
	new checks = get_pcvar_num(g_Checks), interval = get_pcvar_num(g_Interval)
	// Humans in the game: no bots ("c") and no HLTV ("h").
	new players[MAX_PLAYERS], count
	get_players(players, count, "ch")
	for (new i = 0; i < count; i++)
		check_player(players[i], maxPing, maxLoss, checks, interval)
	set_task(float(interval), "check_pings", TASK_CHECK)
}

check_player(id, maxPing, maxLoss, checks, interval)
{
	new ping, loss
	if (!hp_checked(access(id, ADMIN_IMMUNITY) != 0, get_user_time(id, 1)) || !get_user_ping(id, ping, loss)) {
		g_Strikes[id] = 0
		return
	}
	new over = hp_over(ping, loss, maxPing, maxLoss)
	g_Strikes[id] = hp_strikes(g_Strikes[id], over)
	switch (hp_action(g_Strikes[id], checks)) {
		case HP_WARN: warn(id, over, ping, loss, maxPing, maxLoss, hp_seconds_left(g_Strikes[id], checks, interval))
		case HP_KICK: kick(id, over, ping, loss, maxPing, maxLoss)
	}
}

// A ping over the limit is told first: it is the one players can see on the scoreboard.
warn(id, over, ping, loss, maxPing, maxLoss, seconds)
{
	if (over & HP_OVER_PING)
		client_print_color(id, print_team_default, "^4[Ping]^1 Your ping is ^4%d ms^1, above this server's limit of ^4%d ms^1. You'll be kicked in %d seconds if it stays that high.", ping, maxPing, seconds)
	else
		client_print_color(id, print_team_default, "^4[Ping]^1 You're losing ^4%d percent^1 of packets, above this server's limit of ^4%d percent^1. You'll be kicked in %d seconds if it stays that high.", loss, maxLoss, seconds)
}

kick(id, over, ping, loss, maxPing, maxLoss)
{
	new name[MAX_NAME_LENGTH], why[48]
	get_user_name(id, name, charsmax(name))
	if (over & HP_OVER_PING)
		formatex(why, charsmax(why), "ping stayed above %d ms", maxPing)
	else
		formatex(why, charsmax(why), "packet loss stayed above %d percent", maxLoss)
	g_Strikes[id] = 0
	client_print_color(0, print_team_default, "^4[Ping]^1 ^4%s^1 was kicked: their %s.", name, why)
	log_amx("Kicked ^"%s^" (ping %d ms, packet loss %d percent): their %s", name, ping, loss, why)
	server_cmd("kick #%d ^"Your %s, this server's limit.^"", get_user_userid(id), why)
}
