// Game rules the game itself has no setting for, set from Outpost's Settings tab through amxx.cfg and the console.
//   outpost_shield 0|1   whether players may buy the tactical shield
#include <amxmodx>
#include <cstrike>

new g_Shield

public plugin_init()
{
	register_plugin("Outpost rules", "1.0", "Outpost")
	g_Shield = create_cvar("outpost_shield", "1", FCVAR_NONE, "Whether players may buy the tactical shield.", true, 0.0, true, 1.0)
	server_print("[Outpost] Rules ready")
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
