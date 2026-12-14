// What Frag16 Server's game mode plugins (frag16_csdm.sma, frag16_gungame.sma) share: giving a weapon with a full
// backpack, sending the web HUD a number, and telling whether a player has the web HUD.
#if defined _frag16_weapons_included
	#endinput
#endif
#define _frag16_weapons_included

#include <amxmodx>
#include <cstrike>
#include <fun>

// The most backpack ammo each weapon takes, by CSW_ index.
stock const MAX_BPAMMO[] = {
	-1, 52, -1, 90, 1, 32, 1, 100, 90, 1, 120, 100, 100, 90, 90, 90, 100, 120, 30, 120, 200, 32, 90, 120, 90, 2, 35,
	90, 90, -1, 100
}

// Gives the weapon by classname with a full backpack, and returns its CSW_ index (0 for an unknown name).
stock frag16_give(id, const classname[])
{
	new weapon = get_weaponid(classname)
	if (!weapon) return 0
	give_item(id, classname)
	if (weapon < sizeof(MAX_BPAMMO) && MAX_BPAMMO[weapon] > 2) cs_set_user_bpammo(id, weapon, MAX_BPAMMO[weapon])
	return weapon
}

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
