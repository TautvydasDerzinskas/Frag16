// What the game mode checks (csdm/, gungame/) share: every plugin running, and fake clients that join a team, spawn,
// die and come back. Each runs a frame of its own every server frame, as bot plugins' bots do.
#if defined _frag16_check_game_included
	#endinput
#endif
#define _frag16_check_game_included

#include <amxmodx>
#include <cstrike>
#include <fakemeta>
#include <hamsandwich>

new g_CheckBots[4]
new g_CheckBotCount
// What each of them presses every frame, none unless a check sets it.
new Float:g_CheckForward
new g_CheckButtons

// From plugin_init: the fake clients' frames.
stock check_bots_init()
{
	register_forward(FM_StartFrame, "check_bots_frame")
}

// Passes once every plugin the server loaded runs.
stock check_plugins_run(const name[])
{
	new file[64], status[16], unused[2], bad = 0
	for (new index = 0; index < get_pluginsnum(); index++) {
		get_plugin(index, file, charsmax(file), unused, 0, unused, 0, unused, 0, status, charsmax(status))
		if (!equal(status, "running") && !equal(status, "debug")) {
			bad++
			check_fail(name, "%s is %s", file, status)
		}
	}
	if (!bad) check_pass(name)
}

// As bot plugins do: the game builds its player, which clears the fake client flag, so it is set again. The next
// userinfo change then makes AMX Mod X count the client. Xash applies that change on the next frame.
stock check_add_bot(const name[])
{
	if (g_CheckBotCount >= sizeof(g_CheckBots)) return 0
	new bot = engfunc(EngFunc_CreateFakeClient, name)
	if (!bot) return 0
	new reject[128]
	dllfunc(DLLFunc_ClientConnect, bot, name, "127.0.0.1", reject)
	dllfunc(DLLFunc_ClientPutInServer, bot)
	set_pev(bot, pev_flags, pev(bot, pev_flags) | FL_FAKECLIENT)
	set_user_info(bot, "model", "gign")
	g_CheckBots[g_CheckBotCount++] = bot
	return bot
}

// Team "1" (terrorists) or "2" (counter-terrorists), and the first model.
stock check_join(bot, const team[])
{
	engclient_cmd(bot, "jointeam", team)
	engclient_cmd(bot, "joinclass", "1")
}

// A player the game hasn't spawned yet spawns now.
stock check_spawn(bot)
{
	if (!is_user_alive(bot)) cs_user_spawn(bot)
}

// Kills a player as the killer's shot does, which names the weapon in the killer's hand. The game's protection after
// a spawn is lifted first, as firing does. True if the victim died.
stock bool:check_kill(victim, killer)
{
	if (!is_user_alive(victim)) return false
	set_pev(victim, pev_takedamage, DAMAGE_AIM)
	ExecuteHamB(Ham_TakeDamage, victim, killer, killer, 500.0, DMG_BULLET)
	return !is_user_alive(victim)
}

// A player moves, dies and comes back only while it runs commands. The game's spawn clears the fake client flag,
// which bot plugins set again.
public check_bots_frame()
{
	// As much time as passed, so they move at full speed on a slow machine too.
	new Float:frame
	global_get(glb_frametime, frame)
	new msec = clamp(floatround(frame * 1000.0), 1, 100)
	for (new i = 0; i < g_CheckBotCount; i++) {
		new bot = g_CheckBots[i]
		if (!is_user_connected(bot)) continue
		set_pev(bot, pev_flags, pev(bot, pev_flags) | FL_FAKECLIENT)
		engfunc(EngFunc_RunPlayerMove, bot, Float:{0.0, 0.0, 0.0}, g_CheckForward, 0.0, 0.0, g_CheckButtons, 0, msec)
	}
}
