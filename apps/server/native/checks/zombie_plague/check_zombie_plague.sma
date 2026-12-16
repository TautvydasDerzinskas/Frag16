// Zombie Plague 5.0.8 on the Apple Silicon runtime, installed the way Frag16 Server installs it. Every plugin must
// load, and with two fake clients a game mode must start and turn one of them into a zombie with ZP's model and claws.
// Frag16 Server's bridge (native/zombie_plague/frag16_zp.sma) must then send that player its role, health and the
// counts, and a dead player the role and health of the player they watch. ZP's own notices skip a player whose userinfo has "_hud" "web" (native/zombie_plague/frag16_hud.inc). A
// human's flare must keep its color for the light it sends.
#include <amxmodx>
#include <amxmisc>
#include <fakemeta>
#include <cstrike>
#include <zp50_core>
#include <zp50_gamemodes>
#include <frag16_hud>
#include "check.inc"

new g_Bots[2]
new g_Zombie
// The bridge's StatusValue slots each player was last sent.
#define FIRST_SLOT 32
#define SPECIAL_SLOT 100
#define LAST_SLOT 103
new g_Slots[33][LAST_SLOT - FIRST_SLOT + 1]
// The watched player's slots, from 57: the player, their role, health, full health and armour.
#define WATCHED_SLOT 57

public plugin_init()
{
	register_plugin("Check: Zombie Plague", "1.0", "Frag16 Server")
	check_expect("zombie plague plugins run")
	check_expect("zombie plague registers the chosen game modes")
	check_expect("zombie plague game mode starts")
	check_expect("zombie plague infects a player")
	check_expect("zombie plague zombie team")
	check_expect("zombie plague zombie health")
	check_expect("zombie plague zombie model")
	check_expect("zombie plague zombie claws")
	check_expect("zombie plague bridge role")
	check_expect("zombie plague bridge health")
	check_expect("zombie plague bridge counts")
	check_expect("zombie plague bridge mode")
	check_expect("zombie plague bridge picked")
	check_expect("zombie plague scoreboard badge")
	check_expect("zombie plague bridge watched")
	check_expect("zombie plague web hud flag")
	check_expect("zombie plague flare color")
	register_forward(FM_StartFrame, "think")
	register_message(get_user_msgid("StatusValue"), "status_value")
}

public plugin_cfg()
{
	// Every plugin has loaded by now. ZP pauses the game modes it is not running.
	new file[64], status[16], unused[2], bad = 0
	for (new index = 0; index < get_pluginsnum(); index++) {
		get_plugin(index, file, charsmax(file), unused, 0, unused, 0, unused, 0, status, charsmax(status))
		if (!equal(status, "running") && !equal(status, "debug") && !equal(status, "paused")) {
			bad++
			check_fail("zombie plague plugins run", "%s is %s", file, status)
		}
	}
	if (!bad) check_pass("zombie plague plugins run")
	// The host's choice of rounds leaves game modes out of ZP's plugin list: every one still in it registers.
	check_int("zombie plague registers the chosen game modes", zp_gamemodes_get_count(), listed_modes())
	set_task(1.0, "join")
}

public join()
{
	for (new i = 0; i < sizeof g_Bots; i++) {
		new name[32]
		formatex(name, charsmax(name), "Frag16 Server check %d", i + 1)
		new bot = engfunc(EngFunc_CreateFakeClient, name)
		if (!bot) {
			check_fail("zombie plague game mode starts", "could not create a fake client")
			return
		}
		// As in check_cstrike: the game clears the fake client flag, and AMX Mod X counts the client after the next
		// userinfo change, which Xash applies on the next frame.
		new reject[128]
		dllfunc(DLLFunc_ClientConnect, bot, name, "127.0.0.1", reject)
		dllfunc(DLLFunc_ClientPutInServer, bot)
		set_pev(bot, pev_flags, pev(bot, pev_flags) | FL_FAKECLIENT)
		set_user_info(bot, "model", "gign")
		g_Bots[i] = bot
	}
	// The first joins as the web client does.
	set_user_info(g_Bots[0], "_hud", "web")
	set_task(0.5, "pick_teams")
}

// A player joins the game, spawns and moves only while it runs commands. Bot plugins run one each frame.
public think()
{
	for (new i = 0; i < sizeof g_Bots; i++) {
		if (g_Bots[i] && is_user_connected(g_Bots[i]))
			engfunc(EngFunc_RunPlayerMove, g_Bots[i], Float:{0.0, 0.0, 0.0}, 0.0, 0.0, 0.0, 0, 0, 10)
	}
}

public status_value(msg_id, msg_dest, id)
{
	new slot = get_msg_arg_int(1)
	if (id >= 1 && id <= 32 && slot >= FIRST_SLOT && slot <= LAST_SLOT) g_Slots[id][slot - FIRST_SLOT] = get_msg_arg_int(2)
}

public pick_teams()
{
	if (frag16_web_hud(g_Bots[0]) && !frag16_web_hud(g_Bots[1])) check_pass("zombie plague web hud flag")
	else check_fail("zombie plague web hud flag", "got %d and %d", frag16_web_hud(g_Bots[0]), frag16_web_hud(g_Bots[1]))
	// One terrorist and one counter-terrorist start the first round. ZP then picks its mode after zp_gamemode_delay.
	for (new i = 0; i < sizeof g_Bots; i++) {
		engclient_cmd(g_Bots[i], "jointeam", i ? "2" : "1")
		engclient_cmd(g_Bots[i], "joinclass", "1")
	}
	// Both are still human then: ZP starts its game mode after zp_gamemode_delay (10 s).
	set_task(1.0, "flare_check")
}

public flare_check()
{
	flare_color(g_Bots[1])
}

// A human's smoke grenade is a flare (zp50_grenade_flare): when the game gives the thrown grenade its world model, ZP
// keeps the flare's color on it, in pev_punchangle, and every 2 s once it rests sends a light of that color. Kept as
// integers in that float vector, the color came back as 0 here (64-bit cells convert by value), so the flare lit
// nothing. This calls ZP's handler as the game's SetModel would reach it (a plugin's own engine call reaches no
// forwards), then reads the color back: white, as zp_grenade_flare_color 0 has it.
flare_color(human)
{
	// ZP takes a thrower it doesn't know as a zombie, whose grenade is no flare.
	if (!is_user_connected(human)) {
		check_fail("zombie plague flare color", "the fake client %d is not connected", human)
		return
	}
	new grenade = engfunc(EngFunc_CreateNamedEntity, engfunc(EngFunc_AllocString, "info_target"))
	if (!pev_valid(grenade)) {
		check_fail("zombie plague flare color", "could not create an entity")
		return
	}
	// Thrown (its fuse is set) by a human.
	set_pev(grenade, pev_owner, human)
	set_pev(grenade, pev_dmgtime, get_gametime() + 10.0)
	new model[] = "models/w_smokegrenade.mdl"
	if (callfunc_begin("fw_SetModel", "zp50_grenade_flare.amxx") != 1) {
		check_fail("zombie plague flare color", "zp50_grenade_flare.amxx has no fw_SetModel")
		engfunc(EngFunc_RemoveEntity, grenade)
		return
	}
	callfunc_push_int(grenade)
	callfunc_push_str(model, false)
	callfunc_end()
	new Float:color[3]
	pev(grenade, pev_punchangle, color)
	engfunc(EngFunc_RemoveEntity, grenade)
	if (color[0] == 255.0 && color[1] == 255.0 && color[2] == 255.0) check_pass("zombie plague flare color")
	else check_fail("zombie plague flare color", "got %f %f %f, expected white", color[0], color[1], color[2])
}

public zp_fw_gamemodes_start(game_mode_id)
{
	new name[32]
	zp_gamemodes_get_name(game_mode_id, name, charsmax(name))
	server_print("[check] zombie plague started %s", name)
	check_pass("zombie plague game mode starts")
}

public zp_fw_core_infect_post(id, attacker)
{
	if (g_Zombie) return
	g_Zombie = id
	check_int("zombie plague infects a player", zp_core_is_zombie(id), 1)
	// This plugin's forward runs before ZP's own: zp50_gamemodes moves the zombie to the terrorists in it, and the
	// class plugins set health and model. ZP changes the model after a short delay.
	set_task(1.0, "zombie_class")
}

public zombie_class()
{
	check_int("zombie plague zombie team", _:cs_get_user_team(g_Zombie), _:CS_TEAM_T)
	// Every zombie class and the nemesis have more health than a human.
	new health = get_user_health(g_Zombie)
	if (health > 100) check_pass("zombie plague zombie health")
	else check_fail("zombie plague zombie health", "got %d", health)
	new model[32], claws[64]
	get_user_info(g_Zombie, "model", model, charsmax(model))
	pev(g_Zombie, pev_viewmodel2, claws, charsmax(claws))
	check_string("zombie plague zombie model", model, "zombie_source")
	check_string("zombie plague zombie claws", claws, "models/zombie_plague/v_knife_zombie.mdl")

	// Roles 2 to 4 are a zombie, the first zombie and the nemesis.
	new role = g_Slots[g_Zombie][0]
	if (role >= 2 && role <= 4) check_pass("zombie plague bridge role")
	else check_fail("zombie plague bridge role", "got %d", role)
	check_int("zombie plague bridge health", g_Slots[g_Zombie][1], get_user_health(g_Zombie))
	new zombies = g_Slots[g_Zombie][3], humans = g_Slots[g_Zombie][4]
	if (zombies == zp_core_get_zombie_count() && humans == zp_core_get_human_count()) check_pass("zombie plague bridge counts")
	else check_fail("zombie plague bridge counts", "got %d zombies and %d humans", zombies, humans)
	new mode = g_Slots[g_Zombie][6]
	if (mode >= 1) check_pass("zombie plague bridge mode")
	else check_fail("zombie plague bridge mode", "got %d", mode)
	// Infection and nemesis modes pick the zombie, survivor mode the other player, the rest no one.
	new other = g_Bots[0] == g_Zombie ? g_Bots[1] : g_Bots[0]
	new expected = mode == 1 || mode == 4 ? g_Zombie : mode == 5 ? other : 0
	check_int("zombie plague bridge picked", g_Slots[g_Zombie][9], expected)
	// The other player must see the zombie's public role too, even before spectating.
	new group = (g_Zombie - 1) / 8, shift = ((g_Zombie - 1) % 8) * 2
	new badge = (g_Slots[other][SPECIAL_SLOT - FIRST_SLOT + group] >>> shift) & 3
	check_int("zombie plague scoreboard badge", badge, role - 2)
	// The other player dies and watches the zombie, as the game's camera would have them.
	if (!is_user_alive(g_Zombie) || !is_user_alive(other)) {
		check_fail("zombie plague bridge watched", "both players should be alive")
		return
	}
	user_kill(other, 1)
	set_pev(other, pev_iuser2, g_Zombie)
	set_task(0.5, "watched_check", other)
}

public watched_check(watcher)
{
	new watched[5]
	for (new i = 0; i < sizeof watched; i++)
		watched[i] = g_Slots[watcher][WATCHED_SLOT - FIRST_SLOT + i]
	// The zombie's player, its role as the bridge sends it to the zombie itself, its health and full health.
	new role = g_Slots[g_Zombie][0], health = get_user_health(g_Zombie)
	if (watched[0] == g_Zombie && watched[1] == role && watched[2] == health && watched[3] >= health)
		check_pass("zombie plague bridge watched")
	else
		check_fail("zombie plague bridge watched", "got player %d, role %d, health %d of %d; expected %d, %d, %d",
			watched[0], watched[1], watched[2], watched[3], g_Zombie, role, health)
}

// The game mode plugins ZP's plugin list loads, as Frag16 Server wrote it.
listed_modes()
{
	new path[128], line[96], count = 0
	get_configsdir(path, charsmax(path))
	add(path, charsmax(path), "/plugins-zombie_plague.ini")
	new file = fopen(path, "rt")
	if (!file) return -1
	while (fgets(file, line, charsmax(line))) {
		trim(line)
		if (equal(line, "zp50_gamemode_", 14)) count++
	}
	fclose(file)
	return count
}
