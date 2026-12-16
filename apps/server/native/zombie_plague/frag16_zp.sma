// Frag16 Server's Zombie Plague bridge, GPL-3.0-or-later. ZP shows a player's class, health, the round's countdown and
// who a mode picked as HUD text, which the web client can't read, and the game's health message stops at 255. This
// plugin sends those numbers to each player as StatusValue slots from 32 up, and to a dead player or a spectator the
// role, health and armour of the player they watch. CS clients keep only slots below 8 and ignore the rest, so players
// on the regular game see nothing. apps/web/lib/game/match/zombie.ts reads the same slots.
#include <amxmodx>
#include <fakemeta>
#include <zp50_core>
#include <zp50_gamemodes>
#include <zp50_class_nemesis>
#include <zp50_class_survivor>
#include <zp50_ammopacks>

#define MAXPLAYERS 32

enum
{
	SLOT_ROLE = 32,
	SLOT_HEALTH,
	SLOT_MAX_HEALTH,
	SLOT_ZOMBIES,
	SLOT_HUMANS,
	SLOT_COUNTDOWN,
	SLOT_MODE,
	SLOT_WINNER,
	SLOT_AMMO_PACKS,
	// The player a mode with one main player picked: the first zombie, the nemesis or the survivor. 0 otherwise.
	SLOT_PICKED
}
// The player a dead player or a spectator watches, and that player's role, health, full health and armour: all 0 while
// playing, or watching no one alive. Slots 42 to 56 are other plugins'.
enum
{
	SLOT_WATCHED = 57,
	SLOT_WATCHED_ROLE,
	SLOT_WATCHED_HEALTH,
	SLOT_WATCHED_MAX_HEALTH,
	SLOT_WATCHED_ARMOR,
	// Four packed groups of eight players. Slots 62 to 99 are reserved for other plugins.
	SLOT_SPECIAL = 100,
	SLOT_END = SLOT_SPECIAL + 4
}
const SLOTS = SLOT_END - SLOT_ROLE

enum { ROLE_NONE, ROLE_HUMAN, ROLE_ZOMBIE, ROLE_FIRST_ZOMBIE, ROLE_NEMESIS, ROLE_SURVIVOR }
enum { WINNER_NONE, WINNER_ZOMBIES, WINNER_HUMANS, WINNER_NO_ONE }

// Game modes by the name ZP registers them with, numbered from 1. Another mode is sent as 99.
new const MODES[][] = { "Infection Mode", "Multiple Infection Mode", "Swarm Mode", "Nemesis Mode", "Survivor Mode",
	"Plague Mode", "Armageddon Mode" }
enum { MODE_INFECTION = 1, MODE_MULTI, MODE_SWARM, MODE_NEMESIS, MODE_SURVIVOR }
const MODE_OTHER = 99

// The last value each player was sent, by slot; -1 sends it again.
new g_Sent[MAXPLAYERS + 1][SLOTS]
new g_MaxHealth[MAXPLAYERS + 1]
new g_LastRole[MAXPLAYERS + 1]
new g_Health[MAXPLAYERS + 1]
new g_MsgStatusValue
new g_Mode, g_Winner, g_Picked
new Float:g_ModeAt
new cvar_delay

public plugin_init()
{
	register_plugin("[ZP] Frag16 Server bridge", "1.0", "Frag16 Server")
	g_MsgStatusValue = get_user_msgid("StatusValue")
	cvar_delay = get_cvar_pointer("zp_gamemode_delay")
	register_event("HLTV", "round_start", "a", "1=0", "2=0")
	set_task(0.2, "update", 0, "", 0, "b")
}

public client_putinserver(id)
{
	reset(id)
}

public client_disconnected(id)
{
	reset(id)
}

reset(id)
{
	for (new slot = 0; slot < SLOTS; slot++)
		g_Sent[id][slot] = -1
	g_MaxHealth[id] = 0
	g_LastRole[id] = ROLE_NONE
	g_Health[id] = 0
}

public round_start()
{
	// zp50_gamemodes picks the mode this long after the round starts.
	g_ModeAt = get_gametime() + 0.2 + (cvar_delay ? get_pcvar_float(cvar_delay) : 10.0)
	g_Mode = 0
	g_Winner = WINNER_NONE
	g_Picked = 0
}

public zp_fw_gamemodes_start(game_mode_id)
{
	new name[32]
	zp_gamemodes_get_name(game_mode_id, name, charsmax(name))
	g_Mode = MODE_OTHER
	for (new index = 0; index < sizeof MODES; index++)
		if (equal(name, MODES[index])) g_Mode = index + 1
	g_ModeAt = 0.0
	g_Picked = 0
}

public zp_fw_gamemodes_end()
{
	// As zp50_team_scoring decides it.
	if (!zp_core_get_zombie_count()) g_Winner = WINNER_HUMANS
	else if (!zp_core_get_human_count()) g_Winner = WINNER_ZOMBIES
	else g_Winner = WINNER_NO_ONE
	g_ModeAt = 0.0
}

public update()
{
	new zombies = zp_core_get_zombie_count(), humans = zp_core_get_human_count()
	new countdown = g_ModeAt > 0.0 ? floatround(g_ModeAt - get_gametime(), floatround_ceil) : 0
	if (countdown < 0) countdown = 0
	// ZP turns the picked player just after the mode starts. They stay the round's pick if they die.
	if (!g_Picked) g_Picked = picked()
	// Only public scoreboard badges. Rebuild from zero so deaths and disconnects clear their bits.
	new special[4]
	// Everyone's numbers first, so a player watched has theirs before they're sent to whoever watches them.
	for (new id = 1; id <= MAXPLAYERS; id++) {
		if (!is_user_connected(id)) continue
		new role = role_of(id)
		// 0 ordinary, 1 first zombie, 2 nemesis, 3 survivor. No health or private stats.
		if (role >= ROLE_FIRST_ZOMBIE)
			special[(id - 1) / 8] |= (role - ROLE_FIRST_ZOMBIE + 1) << (((id - 1) % 8) * 2)
		new health = is_user_alive(id) ? get_user_health(id) : 0
		// The full amount is the most health seen since the player last changed role.
		if (role != g_LastRole[id]) g_MaxHealth[id] = health
		else if (health > g_MaxHealth[id]) g_MaxHealth[id] = health
		g_LastRole[id] = role
		g_Health[id] = health
	}
	for (new id = 1; id <= MAXPLAYERS; id++) {
		if (!is_user_connected(id)) continue
		send(id, SLOT_ROLE, g_LastRole[id])
		send(id, SLOT_HEALTH, g_Health[id])
		send(id, SLOT_MAX_HEALTH, g_MaxHealth[id])
		send(id, SLOT_ZOMBIES, zombies)
		send(id, SLOT_HUMANS, humans)
		send(id, SLOT_COUNTDOWN, countdown)
		send(id, SLOT_MODE, g_Mode)
		send(id, SLOT_WINNER, g_Winner)
		send(id, SLOT_AMMO_PACKS, zp_ammopacks_get(id))
		send(id, SLOT_PICKED, g_Picked)
		for (new group = 0; group < sizeof special; group++)
			send(id, SLOT_SPECIAL + group, special[group])
		// The player first, so the client takes the numbers after it as theirs.
		new watched = watched_by(id)
		send(id, SLOT_WATCHED, watched)
		send(id, SLOT_WATCHED_ROLE, watched ? g_LastRole[watched] : ROLE_NONE)
		send(id, SLOT_WATCHED_HEALTH, watched ? g_Health[watched] : 0)
		send(id, SLOT_WATCHED_MAX_HEALTH, watched ? g_MaxHealth[watched] : 0)
		send(id, SLOT_WATCHED_ARMOR, watched ? get_user_armor(watched) : 0)
	}
}

// The player alive whom a dead player or a spectator watches, as zp50_hud_info finds them; 0 for none.
watched_by(id)
{
	if (is_user_alive(id)) return 0
	new target = pev(id, pev_iuser2)
	if (target < 1 || target > MAXPLAYERS || target == id || !is_user_alive(target)) return 0
	return target
}

picked()
{
	new role
	switch (g_Mode) {
		case MODE_INFECTION: role = ROLE_FIRST_ZOMBIE
		case MODE_NEMESIS: role = ROLE_NEMESIS
		case MODE_SURVIVOR: role = ROLE_SURVIVOR
		default: return 0
	}
	for (new id = 1; id <= MAXPLAYERS; id++)
		if (is_user_connected(id) && role_of(id) == role) return id
	return 0
}

role_of(id)
{
	if (!is_user_alive(id)) return ROLE_NONE
	if (zp_core_is_zombie(id)) {
		if (zp_class_nemesis_get(id)) return ROLE_NEMESIS
		return zp_core_is_first_zombie(id) ? ROLE_FIRST_ZOMBIE : ROLE_ZOMBIE
	}
	return zp_class_survivor_get(id) ? ROLE_SURVIVOR : ROLE_HUMAN
}

send(id, slot, value)
{
	// The client reads the short as unsigned: 0 to 65535.
	value = clamp(value, 0, 65535)
	if (g_Sent[id][slot - SLOT_ROLE] == value) return
	g_Sent[id][slot - SLOT_ROLE] = value
	// emessage, so other plugins (and the runtime check) see it like a message from the game.
	emessage_begin(MSG_ONE, g_MsgStatusValue, _, id)
	ewrite_byte(slot)
	ewrite_short(value)
	emessage_end()
}
