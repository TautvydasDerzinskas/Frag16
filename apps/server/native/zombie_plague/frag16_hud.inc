// Frag16 Server: who gets Zombie Plague's own HUD texts. GPL-3.0-or-later.
// The web client draws the round's notices, infections, winner and the player's health itself, so it sets "_hud" "web"
// in its userinfo and zp508.patch routes those texts through here, past such players. Players on the regular game
// still get them. Keys starting with "_" stay on the server: other clients never see them.
#if defined _frag16_hud_included
	#endinput
#endif
#define _frag16_hud_included

#include <amxmodx>

// Whether the web client draws this player's HUD.
stock bool:frag16_web_hud(id)
{
	new value[8]
	get_user_info(id, "_hud", value, charsmax(value))
	return bool:equal(value, "web")
}

// ShowSyncHudMsg(0, sync, ...) for every player but those the web client draws for. %L with LANG_PLAYER is each
// player's language, as with 0.
stock frag16_sync_hud(sync, const message[], any:...)
{
	new text[512]
	for (new id = 1; id <= MaxClients; id++)
	{
		if (!is_user_connected(id) || frag16_web_hud(id))
			continue
		SetGlobalTransTarget(id)
		vformat(text, charsmax(text), message, 3)
		ShowSyncHudMsg(id, sync, "%s", text)
	}
}
