// Who a player is, for what Frag16 Server's plugins keep about them between visits: the admin plugin's roles and bans,
// the vote kick's waits and War3FT's saved XP.
#if defined _frag16_player_id_included
	#endinput
#endif
#define _frag16_player_id_included

// The longest key frag16_player_key writes, without its end: "name:" and a name of 31 characters, every one of them a
// quote a database doubles.
#define FRAG16_KEY_MAX 67

// Whether an ID tells one player from another. Xash3D's is "ID_" and the client's own uuid, but it gives generic ones
// to bots, a listen server's own player and every player of a LAN server.
stock bool:frag16_specific_id(const authid[])
{
	static const generic[][] = { "", "ID_", "ID_LAN", "ID_LOOPBACK", "ID_BOT", "BOT", "HLTV", "STEAM_ID_LAN",
		"STEAM_ID_PENDING", "VALVE_ID_LAN", "VALVE_ID_PENDING", "UNKNOWN", "4294967295" }
	for (new i = 0; i < sizeof(generic); i++) {
		if (equali(authid, generic[i]))
			return false
	}
	return true
}

// Who a player is across visits: for a web player, the SHA-256 of the secret their browser keeps for this server (the
// play page sends it as userinfo "_oa", and the admin plugin knows them by the same hash); else their Xash3D ID; else
// "name:" and their name in lower case. Web players all arrive through the host's bridge, so an address names no one.
stock frag16_player_key(id, key[], len)
{
	new value[64]
	get_user_info(id, "_oa", value, charsmax(value))
	if (value[0]) {
		hash_string(value, Hash_Sha256, key, len)
		return
	}
	get_user_authid(id, value, charsmax(value))
	if (frag16_specific_id(value)) {
		copy(key, len, value)
		return
	}
	get_user_name(id, value, charsmax(value))
	strtolower(value)
	formatex(key, len, "name:%s", value)
}
