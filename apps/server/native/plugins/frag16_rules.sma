// Game rules the game itself has no setting for, set from Frag16 Server's Settings tab through amxx.cfg and the
// console.
//   frag16_shield 0|1      whether players may buy the tactical shield
//   frag16_bombtimer 0|1   whether the round timer counts down the planted bomb
#include <amxmodx>
#include <cstrike>

new g_Shield
new g_BombTimer
new g_C4Timer
new g_ShowTimer
new g_RoundTime

public plugin_init()
{
	register_plugin("Frag16 Server rules", "1.0", "Frag16 Server")
	g_Shield = create_cvar("frag16_shield", "1", FCVAR_NONE, "Whether players may buy the tactical shield.", true, 0.0, true, 1.0)
	g_BombTimer = create_cvar("frag16_bombtimer", "1", FCVAR_NONE, "Whether the round timer counts down the planted bomb.", true, 0.0, true, 1.0)
	g_C4Timer = get_cvar_pointer("mp_c4timer")
	g_ShowTimer = get_user_msgid("ShowTimer")
	g_RoundTime = get_user_msgid("RoundTime")
	register_logevent("bomb_planted", 3, "2=Planted_The_Bomb")
	server_print("[Frag16] Rules ready")
}

// Called for every buy command, from players' menus, binds and bots, before the game checks it.
public CS_OnBuyAttempt(id, item)
{
	if (item != CSI_SHIELD || get_pcvar_num(g_Shield))
		return PLUGIN_CONTINUE
	if (!is_user_bot(id))
		client_print(id, print_center, "The tactical shield is off on this server.")
	return PLUGIN_HANDLED
}

// The game hides the round timer once the bomb is planted. A second later, once every client has heard of the plant,
// the timer comes back counting down the bomb's fuse instead.
public bomb_planted()
{
	if (get_pcvar_num(g_BombTimer))
		set_task(1.0, "show_bomb_timer")
}

public show_bomb_timer()
{
	message_begin(MSG_ALL, g_ShowTimer)
	message_end()
	message_begin(MSG_ALL, g_RoundTime)
	write_short(max(get_pcvar_num(g_C4Timer) - 1, 0))
	message_end()
}
