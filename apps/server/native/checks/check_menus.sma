// New-style menus on a CS server. menu_display reads the player's joining state and open menu through the gamedata,
// so it needs the core to have loaded the gamedata. Zombie Plague's class and game menus are new-style menus.
#include <amxmodx>
#include <fakemeta>
#include "check.inc"

new g_Bot

public plugin_init()
{
	register_plugin("Check: menus", "1.0", "Frag16 Server")
	check_expect("new menu displays to a CS player")
	check_expect("new menu is the player's open menu")
	set_task(1.0, "join")
}

public join()
{
	g_Bot = engfunc(EngFunc_CreateFakeClient, "Frag16 Server menus")
	if (!g_Bot) {
		check_fail("new menu displays to a CS player", "could not create a fake client")
		return
	}
	// As in check_cstrike: AMX Mod X counts the client after the next userinfo change.
	new reject[128]
	dllfunc(DLLFunc_ClientConnect, g_Bot, "Frag16 Server menus", "127.0.0.1", reject)
	dllfunc(DLLFunc_ClientPutInServer, g_Bot)
	set_pev(g_Bot, pev_flags, pev(g_Bot, pev_flags) | FL_FAKECLIENT)
	set_user_info(g_Bot, "model", "gign")
	set_task(0.5, "joined")
}

public joined()
{
	new menu = menu_create("Frag16 Server check", "chosen")
	menu_additem(menu, "Item")
	check_int("new menu displays to a CS player", menu_display(g_Bot, menu), 1)
	new old, shown
	player_menu_info(g_Bot, old, shown)
	check_int("new menu is the player's open menu", shown, menu)
}

public chosen(id, menu, item)
{
}
