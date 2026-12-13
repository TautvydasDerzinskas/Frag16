// The vote kick's rules (votekick.sma), as pure functions its runtime check (checks/check_votekick.sma) tests too.
#if defined _outpost_votekick_included
	#endinput
#endif
#define _outpost_votekick_included

// Kills a player needs before they may start a vote kick.
#define VK_MIN_KILLS 5
// Seconds between one player's votes.
#define VK_COOLDOWN 300
// Seconds a vote runs.
#define VK_VOTE_TIME 30
// Seconds a player voted off is kept out.
#define VK_BAN_TIME 300
// Share of the voters, in percent, that must vote yes, and the fewest yes votes that can pass a vote.
#define VK_PERCENT 60
#define VK_MIN_YES 2
// Humans a team needs, the player to kick among them, for a vote: with two, the starter alone would decide.
#define VK_MIN_TEAM 3

// Each player's vote kick state goes to them as StatusValue slots, after Zombie Plague's bridge (32 to 41). CS clients
// keep only slots below 8; the web HUD reads these (apps/web/lib/game/match/voteKick.ts). The value comes first.
#define VK_SLOT_STATE 42
#define VK_SLOT_VALUE 43

// The states, and what the value slot holds in each.
#define VK_HIDDEN 0   // alive, a spectator or not on a team
#define VK_READY 1    // may start a vote now
#define VK_KILLS 2    // value: kills still needed
#define VK_WAIT 3     // value: seconds until this player may start another vote
#define VK_RUNNING 4  // a vote is running on the server
#define VK_TEAM 5     // value: VK_MIN_TEAM when the team has too few humans, 0 when no one on it can be voted off

// Whether a player may start a vote kick now, and the number that goes with the answer (above). `humans` counts the
// team's human players, the player included; `targets` those of them who could be voted off.
stock vk_state(bool:onTeam, bool:alive, kills, wait, bool:running, humans, targets, &value)
{
	value = 0
	if (!onTeam || alive)
		return VK_HIDDEN
	if (running)
		return VK_RUNNING
	if (kills < VK_MIN_KILLS) {
		value = VK_MIN_KILLS - kills
		return VK_KILLS
	}
	if (wait > 0) {
		value = wait
		return VK_WAIT
	}
	if (humans < VK_MIN_TEAM) {
		value = VK_MIN_TEAM
		return VK_TEAM
	}
	if (targets < 1)
		return VK_TEAM
	return VK_READY
}

// Yes votes a vote needs: VK_PERCENT of the voters, rounded up, and never fewer than VK_MIN_YES.
stock vk_needed(voters)
{
	new needed = (voters * VK_PERCENT + 99) / 100
	return needed < VK_MIN_YES ? VK_MIN_YES : needed
}

// 1 when a vote has passed, -1 when it has failed, 0 while the votes still to come could go either way. A vote that
// is `over` (its time is up) and hasn't passed has failed.
stock vk_outcome(yes, no, voters, bool:over)
{
	new needed = vk_needed(voters)
	if (yes >= needed)
		return 1
	if (over || voters - no < needed)
		return -1
	return 0
}

// Whether an ID tells one player from another. Xash3D's is "ID_" and the client's own uuid, but it gives generic ones
// to bots, a listen server's own player and every player of a LAN server.
stock bool:vk_specific_id(const authid[])
{
	static const generic[][] = { "", "ID_", "ID_LAN", "ID_LOOPBACK", "ID_BOT", "BOT", "HLTV", "STEAM_ID_LAN",
		"STEAM_ID_PENDING", "VALVE_ID_LAN", "VALVE_ID_PENDING", "UNKNOWN", "4294967295" }
	for (new i = 0; i < sizeof(generic); i++) {
		if (equali(authid, generic[i]))
			return false
	}
	return true
}

// Who a player is across reconnects, for their wait and a kick: their ID, else their address (without the port), else
// their name. Web players all come through the host's bridge from a local address, which names no one.
stock vk_key(const authid[], const ip[], const name[], key[], len)
{
	if (vk_specific_id(authid))
		formatex(key, len, "id %s", authid)
	else if (ip[0] && !equal(ip, "127.", 4) && !equali(ip, "loopback"))
		formatex(key, len, "ip %s", ip)
	else
		formatex(key, len, "name %s", name)
	// The saved list puts keys in quotes.
	replace_string(key, len, "^"", "'")
}
