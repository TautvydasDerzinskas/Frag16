#if defined _frag16_hud_included
	#endinput
#endif
#define _frag16_hud_included

#include <amxmodx>

// The web client sets "_hud" "web" in its userinfo: it draws the mode's HUD and menus itself. Keys starting with "_"
// stay on the server.
stock bool:frag16_web_hud(id)
{
	new value[8]
	get_user_info(id, "_hud", value, charsmax(value))
	return bool:equal(value, "web")
}

// A number for the web HUD: StatusValue slots from 8 up, which CS clients ignore. The message reads it as a short.
// Sent as Zombie Plague's bridge sends its own, where plugins that hook the message (register_message) see it too.
stock frag16_send_slot(id, msg, slot, value)
{
	emessage_begin(MSG_ONE, msg, _, id)
	ewrite_byte(slot)
	ewrite_short(value)
	emessage_end()
}
