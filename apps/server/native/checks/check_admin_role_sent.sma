// An admin's HUD is told their role again once they are really in the game (plugins/frag16_admin.sma). The engine drops
// messages to a player who is still loading, so a role sent then is lost, and the game's ResetHUD, sent as it runs the
// player's first move, is the sign that they can be told. The player is a fake client that signs in with a name and
// password and that the admin plugin then takes for a person, as in check_local_admin. They don't move at first, as a
// loading player doesn't: what they are sent until then stands for what the engine would drop.
#include <amxmodx>
#include <fakemeta>
#include "check.inc"
#include "frag16_admin.inc"

// Long enough for the plugin's one-second timer to run twice.
#define WAIT 2.5

new const NAME[] = "Loading admin"
new const PASSWORD[] = "still-loading"

new const SENT_ONCE[] = "a loading admin's role is sent once"
new const SHIELD_SENT[] = "a loading admin's shield is sent"
new const HUD_RESET[] = "the game resets the admin's HUD at their first move only"
new const SENT_AGAIN[] = "the role is sent again after the HUD reset"
new const SHIELD_AGAIN[] = "the shields are sent again after the HUD reset"

new g_Player, g_Resets
// Since the last clear_sent(): how often the player's role was sent and its value, and whether their own shield was.
new g_RoleSends, g_RoleSent, bool:g_ShieldSent

public plugin_init()
{
	register_plugin("Check: admin role sent", "1.0", "Frag16 Server")
	check_expect(SENT_ONCE)
	check_expect(SHIELD_SENT)
	check_expect(HUD_RESET)
	check_expect(SENT_AGAIN)
	check_expect(SHIELD_AGAIN)
	register_message(get_user_msgid("StatusValue"), "status_value")
	register_event("ResetHUD", "reset_hud", "b")
}

public plugin_cfg()
{
	new hashed[65]
	hash_string(PASSWORD, Hash_Sha256, hashed, charsmax(hashed))
	server_cmd("oa_password ^"%s^" %s admin", NAME, hashed)
	set_task(1.5, "join")
}

public join()
{
	g_Player = engfunc(EngFunc_CreateFakeClient, NAME)
	if (g_Player) {
		new reject[128]
		engfunc(EngFunc_SetClientKeyValue, g_Player, engfunc(EngFunc_GetInfoKeyBuffer, g_Player), "_pw", PASSWORD)
		dllfunc(DLLFunc_ClientConnect, g_Player, NAME, "127.0.0.1", reject)
		dllfunc(DLLFunc_ClientPutInServer, g_Player)
		set_pev(g_Player, pev_flags, pev(g_Player, pev_flags) | FL_FAKECLIENT)
		set_user_info(g_Player, "model", "gign")
	}
	set_task(0.5, "loading")
}

public loading()
{
	if (!g_Player || !is_user_connected(g_Player)) {
		fail_all("the player isn't connected")
		return
	}
	set_pev(g_Player, pev_flags, pev(g_Player, pev_flags) & ~FL_FAKECLIENT)
	clear_sent()
	set_task(WAIT, "first_move")
}

public first_move()
{
	check_role(SENT_ONCE)
	check_int(SHIELD_SENT, _:g_ShieldSent, 1)
	new before = g_Resets, Float:angles[3]
	clear_sent()
	engfunc(EngFunc_RunPlayerMove, g_Player, angles, 0.0, 0.0, 0.0, 0, 0, 100)
	if (before) check_fail(HUD_RESET, "it was reset %d times before", before)
	else check_int(HUD_RESET, g_Resets, 1)
	set_task(WAIT, "report")
}

public report()
{
	check_role(SENT_AGAIN)
	check_int(SHIELD_AGAIN, _:g_ShieldSent, 1)
	server_cmd("kick #%d", get_user_userid(g_Player))
}

public status_value(msg, dest, id)
{
	if (!g_Player || id != g_Player)
		return
	new slot = get_msg_arg_int(1), value = get_msg_arg_int(2)
	if (slot == OA_SLOT) {
		g_RoleSends++
		g_RoleSent = value
	} else if (slot == OA_BADGES + (g_Player - 1) / 16 && (value & oa_badge_bit(g_Player, OA_ADMIN))) {
		g_ShieldSent = true
	}
}

public reset_hud(id)
{
	if (g_Player && id == g_Player)
		g_Resets++
}

clear_sent()
{
	g_RoleSends = 0
	g_RoleSent = OA_NONE
	g_ShieldSent = false
}

check_role(const name[])
{
	if (g_RoleSends != 1) check_fail(name, "it was sent %d times", g_RoleSends)
	else check_int(name, g_RoleSent, OA_ADMIN)
}

fail_all(const why[])
{
	check_fail(SENT_ONCE, why)
	check_fail(SHIELD_SENT, why)
	check_fail(HUD_RESET, why)
	check_fail(SENT_AGAIN, why)
	check_fail(SHIELD_AGAIN, why)
}
