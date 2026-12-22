// Frag16 Server's admin rules, as pure functions: frag16_admin.sma decides with them, checks/check_frag16_admin.sma
// tests them. Roles go up from none to owner; each one can do what the one below can and more.
#if defined _frag16_admin_included
	#endinput
#endif
#define _frag16_admin_included

#define OA_NONE      0
#define OA_MODERATOR 1
#define OA_ADMIN     2
#define OA_OWNER     3

// StatusValue slot that tells a player's web HUD their role, after the vote kick's 42 and 43.
#define OA_SLOT 44
// Public scoreboard shields after Zombie Plague's 57..61. Each short describes sixteen player slots.
#define OA_BADGES 62

stock oa_badge_bit(id, role)
{
	return role >= OA_ADMIN ? (1 << ((id - 1) % 16)) : 0
}
// A moderator's longest ban, in minutes.
#define OA_MODERATOR_BAN 1440
// The most characters of entries on one oa_list line. AMX Mod X cuts a console line it sends a player at 125 bytes, and
// each line starts "[oa] p" or "[oa] m".
#define OA_LIST_LINE 119
// A map vote's length, in seconds, and the most maps on it.
#define OA_VOTE_TIME 20
#define OA_VOTE_MAPS 5

// What an admin can do. Each needs a role (oa_needs).
enum {
	OA_SLAP, OA_SLAY, OA_TEAM, OA_KICK, OA_BAN, OA_VOTE, OA_MAP, OA_RESTART, OA_BOTS, OA_GRANT, OA_REVOKE, OA_LIST, OA_NEWGAME
}

stock const OA_ROLE_NAMES[][] = { "", "moderator", "admin", "owner" }

// AMX Mod X's access flags for each role, so other plugins (the vote kick's immunity, say) know an admin.
stock const OA_ROLE_FLAGS[][] = { "", "acejuv", "abcdefjmuv", "abcdefghijklmnopqrstuv" }

// The role a name stands for ("admin"); -1 for none.
stock oa_role(const name[])
{
	for (new role = OA_MODERATOR; role <= OA_OWNER; role++)
		if (equali(name, OA_ROLE_NAMES[role]))
			return role
	return -1
}

// The least role that may do an action.
stock oa_needs(action)
{
	switch (action) {
		case OA_SLAP, OA_SLAY, OA_TEAM, OA_KICK, OA_BAN, OA_VOTE, OA_LIST: return OA_MODERATOR
		case OA_MAP, OA_RESTART, OA_NEWGAME, OA_BOTS, OA_GRANT: return OA_ADMIN
		case OA_REVOKE: return OA_OWNER
	}
	return OA_OWNER + 1
}

// Whether `actor` may do `action` to a player of role `target` (OA_NONE for actions on no one). Nobody acts on another
// admin in game, except the owner taking an admin's role away; the server console (Frag16 Server) may do anything.
stock bool:oa_may(actor, action, target = OA_NONE, bool:console = false)
{
	if (console)
		return true
	if (actor < oa_needs(action))
		return false
	if (action == OA_REVOKE)
		return target != OA_NONE && target < OA_OWNER
	return target == OA_NONE
}

// Whether `actor` may give a player the role `role`: the owner gives admin or moderator, an admin only moderator.
// Only the console makes owners.
stock bool:oa_may_grant(actor, role, bool:console = false)
{
	if (role < OA_MODERATOR || role > OA_OWNER)
		return false
	if (console)
		return true
	return oa_may(actor, OA_GRANT) && role < OA_OWNER && (actor == OA_OWNER || role < actor)
}

// The longest ban `actor` may give, in minutes; 0 for any length (including until removed).
stock oa_ban_limit(actor, bool:console = false)
{
	return console || actor >= OA_ADMIN ? 0 : OA_MODERATOR_BAN
}

// Whether a ban of `minutes` (0 = until removed) is within `actor`'s limit.
stock bool:oa_ban_allowed(actor, minutes, bool:console = false)
{
	new limit = oa_ban_limit(actor, console)
	return minutes >= 0 && (limit == 0 || (minutes > 0 && minutes <= limit))
}

// Whether the game leaves a player of `role` in however long they idle or spectate: everyone with a role. The game
// kicks other players whose view hasn't moved for two rounds (mp_autokick, which also kicks team killers).
stock bool:oa_never_idle(role)
{
	return role > OA_NONE
}

// An invite code as typed ("7k2-qx9 "), as stored: letters upper case, without dashes or spaces.
stock oa_code(const typed[], code[], len)
{
	new n = 0
	for (new i = 0; typed[i] && n < len; i++) {
		new c = typed[i]
		if (c == '-' || c == ' ')
			continue
		code[n++] = (c >= 'a' && c <= 'z') ? c - 32 : c
	}
	code[n] = 0
	return n
}

// The map vote's winner: the most votes, the earlier map on a tie; -1 when no one voted.
stock oa_vote_winner(const votes[], count)
{
	new best = -1
	for (new i = 0; i < count; i++)
		if (votes[i] > 0 && (best < 0 || votes[i] > votes[best]))
			best = i
	return best
}

// Adds an entry to an oa_list line; false, adding nothing, when the line is too full and must be sent first.
stock bool:oa_pack(line[], const entry[])
{
	if (strlen(line) + strlen(entry) > OA_LIST_LINE)
		return false
	add(line, OA_LIST_LINE, entry)
	return true
}

// Whether a player is on the server's own computer (desktop app only). `ownIp`: their address is one of this
// computer's, or any 127.x.x.x. `bridged`: that address is the play page's bridge, and their local UDP port is one the
// bridge lists, which then says (`bridgeHost`) whether the web player's browser is on this computer. A bridged player
// is local only as the bridge says, as the bridge's own address is 127.0.0.1 for every web player.
stock bool:oa_local(bool:ownIp, bool:bridged, bool:bridgeHost)
{
	return bridged ? bridgeHost : ownIp
}

// A player's role with the local-admin rule: at least admin when they're on the server's own computer and the rule is on,
// unless their role was taken away or lowered for this visit (`waived`).
stock oa_local_role(role, bool:local, bool:enabled, bool:waived)
{
	return local && enabled && !waived ? max(role, OA_ADMIN) : role
}

// Whether an address is a loopback one: 127.x.x.x.
stock bool:oa_loopback(const ip[])
{
	return ip[0] == '1' && ip[1] == '2' && ip[2] == '7' && ip[3] == '.'
}

// Splits "1.2.3.4:27005" into its address and port; a text with no port gives port 0.
stock oa_split_address(const text[], ip[], len, &port)
{
	new colon = contain(text, ":")
	copyc(ip, len, text, ':')
	port = colon < 0 ? 0 : str_to_num(text[colon + 1])
}
