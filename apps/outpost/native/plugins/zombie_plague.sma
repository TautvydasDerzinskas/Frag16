/*
 * Zombie Plague 5.0 family, Infection mode for Outpost.
 * ZP Dev Team (MeRcyLeZZ), DRON12261 and Outpost contributors.
 * GPL, see the included GPLv3.txt. Ported December 2026 from zp50_core.sma
 * and zp50_gamemode_infection.sma (source details in native/README.md).
 * Merges the two scripts, replacing dynamic natives and x86 modules with
 * ReGameDLL callbacks. Uses the existing team models and green highlights.
 */
#include <amxmodx>

native outpost_zp_enable()
native outpost_zp_role(id, team, first = 0)

#define TASK_START 2050
#define flag_get(%1,%2) (%1 & (1 << (%2 & 31)))
#define flag_set(%1,%2) %1 |= (1 << (%2 & 31))
#define flag_unset(%1,%2) %1 &= ~(1 << (%2 & 31))

new g_MaxPlayers, g_IsZombie, g_TargetPlayer
new bool:g_Active, bool:g_Ended

public plugin_init()
{
    register_plugin("Zombie Plague Infection", "5.0-port", "ZP Dev Team / Outpost")
    if (!outpost_zp_enable()) {
        set_fail_state("Incompatible ReGameDLL interface")
        return
    }
    g_MaxPlayers = get_maxplayers()
    register_event("HLTV", "round_reset", "a", "1=0", "2=0")
    register_logevent("round_start", 2, "1=Round_Start")
    register_logevent("round_end", 2, "1=Round_End")
    register_event("ResetHUD", "player_spawn", "b")
    register_cvar("zp_version", "5.0-infection", FCVAR_SERVER|FCVAR_SPONLY)
    set_cvar_num("mp_autoteambalance", 0)
    set_cvar_num("mp_limitteams", 0)
    server_print("[Outpost] Zombie Plague Infection ready")
}

public round_reset()
{
    remove_task(TASK_START)
    g_Ended = false
    g_Active = false
    g_IsZombie = 0
    for (new id = 1; id <= g_MaxPlayers; id++)
        outpost_zp_role(id, 0)
    set_task(12.0, "start_infection", TASK_START)
}

public round_start()
{
    if (g_Active) return
    g_Ended = false
    remove_task(TASK_START)
    set_task(8.0, "start_infection", TASK_START)
    client_print(0, print_center, "Infection begins in 8 seconds")
}

public round_end()
{
    remove_task(TASK_START)
    g_Ended = true
    g_Active = false
}

public client_connect(id)
{
    flag_unset(g_IsZombie, id)
    outpost_zp_role(id, 0)
}

public player_spawn(id)
{
    if (g_Active && is_user_alive(id) && !flag_get(g_IsZombie, id))
        outpost_zp_role(id, 2)
}

public start_infection()
{
    if (g_Ended || g_Active) return
    new count = GetAliveCount()
    if (count < 2) {
        set_task(3.0, "start_infection", TASK_START)
        return
    }
    g_TargetPlayer = GetRandomAlive(random_num(1, count))
    if (g_TargetPlayer < 1 || !InfectPlayer(g_TargetPlayer, true)) {
        set_task(1.0, "start_infection", TASK_START)
        return
    }
    g_Active = true
    for (new id = 1; id <= g_MaxPlayers; id++) {
        if (is_user_alive(id) && !flag_get(g_IsZombie, id))
            outpost_zp_role(id, 2)
    }
    server_print("[ZP] Infection started with %d players", count)
}

// Convert the victim instead of applying damage, except for the last human.
// The final elimination lets CS finish the round normally.
public zp_on_damage(victim, attacker)
{
    if (g_Ended) return 0
    if (!g_Active) return 1
    if (!flag_get(g_IsZombie, attacker)) return 0
    if (flag_get(g_IsZombie, victim)) return 1
    if (GetHumanCount() <= 1 || !is_user_alive(attacker)) return 0
    return InfectPlayer(victim, false)
}

InfectPlayer(id, bool:first)
{
    if (!outpost_zp_role(id, 1, first)) return 0
    flag_set(g_IsZombie, id)
    new name[32]
    get_user_name(id, name, charsmax(name))
    if (first)
        client_print(0, print_center, "%s is the first zombie!", name)
    else
        client_print(0, print_center, "%s has been infected!", name)
    client_print(id, print_chat, "[ZP] You are infected. Tag the remaining humans.")
    return 1
}
// Get Human Count -returns alive humans number-
GetHumanCount()
{
	new iHumans, id
	
	for (id = 1; id <= g_MaxPlayers; id++)
	{
		if (is_user_alive(id) && !flag_get(g_IsZombie, id))
			iHumans++
	}
	
	return iHumans;
}

// Get Alive Count -returns alive players number-
GetAliveCount()
{
	new iAlive, id
	
	for (id = 1; id <= g_MaxPlayers; id++)
	{
		if (is_user_alive(id))
			iAlive++
	}
	
	return iAlive;
}

// Get Random Alive -returns index of alive player number target_index -
GetRandomAlive(target_index)
{
	new iAlive, id
	
	for (id = 1; id <= g_MaxPlayers; id++)
	{
		if (is_user_alive(id))
			iAlive++
		
		if (iAlive == target_index)
			return id;
	}
	
	return -1;
}
