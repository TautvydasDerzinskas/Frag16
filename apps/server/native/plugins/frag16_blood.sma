// Blood, as each player chooses: on, off, or as the server has it. The game makes blood while violence_hblood and
// violence_ablood are 1, their default, and this plugin sends each blood message only to the players who want it. A
// player with blood off gets none of them, so their game has no blood to spawn or draw: faster in a big fight.
//   frag16_blood 0|1   the server's choice, for players who haven't made their own
// A player's own choice is their userinfo _blood, "1" or "0". Keys starting with "_" stay on the server. The web client
// sets it from its Blood setting; a desktop player can type setinfo _blood 0 before joining.
// The blood is TE_BLOODSPRITE (a spray with drips), TE_BLOOD and TE_BLOODSTREAM (particles), and the decal temp
// entities when they paint a blood stain (BLOOD_DECALS).
#include <amxmodx>
#include <fakemeta>
#include "frag16_blood.inc"

new g_Server
// Each player's choice, from their userinfo.
new g_Choice[MAX_PLAYERS + 1] = { BLOOD_SERVER, ... }
// The decals that are blood stains, by the engine's number.
new bool:g_BloodDecal[BLOOD_MAX_DECALS]

public plugin_init()
{
	register_plugin("Frag16 Server blood", "1.0", "Frag16 Server")
	g_Server = create_cvar("frag16_blood", "1", FCVAR_NONE, "Whether players who haven't chosen for themselves see blood.", true, 0.0, true, 1.0)
	for (new i = 0; i < sizeof BLOOD_DECALS; i++) {
		new decal = engfunc(EngFunc_DecalIndex, BLOOD_DECALS[i])
		if (decal >= 0 && decal < BLOOD_MAX_DECALS)
			g_BloodDecal[decal] = true
	}
	register_message(SVC_TEMPENTITY, "temp_entity")
	server_print("[Frag16] Blood ready")
}

public client_putinserver(id)
{
	read_choice(id)
}

public client_infochanged(id)
{
	read_choice(id)
}

public client_disconnected(id)
{
	g_Choice[id] = BLOOD_SERVER
}

read_choice(id)
{
	new value[4]
	get_user_info(id, "_blood", value, charsmax(value))
	g_Choice[id] = blood_choice(value)
}

bool:wants(id)
{
	return blood_wanted(g_Choice[id], get_pcvar_num(g_Server))
}

// Players who get messages: bots get none.
bool:listening(id)
{
	return is_user_connected(id) && !is_user_bot(id)
}

bool:is_blood(type)
{
	if (blood_effect(type)) return true
	if (!decal_effect(type)) return false
	new decal = decal_number(type, get_msg_arg_int(5))
	return decal >= 0 && decal < BLOOD_MAX_DECALS && g_BloodDecal[decal]
}

public temp_entity(msgid, dest, receiver)
{
	if (!is_blood(get_msg_arg_int(1)))
		return PLUGIN_CONTINUE
	// Sent to one player: whether they want it. The init string and spectator proxies get what the game sends.
	if (dest == MSG_ONE || dest == MSG_ONE_UNRELIABLE)
		return receiver > 0 && receiver <= MaxClients && !wants(receiver) ? PLUGIN_HANDLED : PLUGIN_CONTINUE
	if (dest == MSG_INIT || dest == MSG_SPEC)
		return PLUGIN_CONTINUE

	new players = 0, wanting = 0
	for (new id = 1; id <= MaxClients; id++) {
		if (!listening(id)) continue
		players++
		if (wants(id)) wanting++
	}
	switch (blood_route(wanting, players)) {
		case BLOOD_PASS: return PLUGIN_CONTINUE
		case BLOOD_DROP: return PLUGIN_HANDLED
	}

	// A copy to each player who wants it. Where the game sent it only near the blood, a copy goes to those who can see
	// the spot: never more than the game would have sent them.
	new Float:origin[3]
	new bool:nearby = blood_nearby(dest)
	if (nearby) get_msg_origin(origin)
	new bool:reliable = blood_reliable(dest)
	for (new id = 1; id <= MaxClients; id++) {
		if (listening(id) && wants(id) && (!nearby || sees(id, origin)))
			send_copy(id, reliable)
	}
	return PLUGIN_HANDLED
}

// Whether nothing solid stands between the player's eyes and `origin`.
bool:sees(id, Float:origin[3])
{
	new Float:eyes[3], Float:offset[3], Float:fraction
	pev(id, pev_origin, eyes)
	pev(id, pev_view_ofs, offset)
	eyes[0] += offset[0]
	eyes[1] += offset[1]
	eyes[2] += offset[2]
	engfunc(EngFunc_TraceLine, eyes, origin, IGNORE_MONSTERS, id, 0)
	get_tr2(0, TR_flFraction, fraction)
	return fraction >= 1.0
}

// The message being hooked, argument for argument, to one player. AMX Mod X sends it to the engine directly, so it
// doesn't come back through this hook.
send_copy(id, bool:reliable)
{
	message_begin(reliable ? MSG_ONE : MSG_ONE_UNRELIABLE, SVC_TEMPENTITY, _, id)
	for (new arg = 1, count = get_msg_args(); arg <= count; arg++) {
		switch (get_msg_argtype(arg)) {
			case ARG_BYTE: write_byte(get_msg_arg_int(arg))
			case ARG_CHAR: write_char(get_msg_arg_int(arg))
			case ARG_SHORT: write_short(get_msg_arg_int(arg))
			case ARG_LONG: write_long(get_msg_arg_int(arg))
			case ARG_ANGLE: write_angle_f(get_msg_arg_float(arg))
			case ARG_COORD: write_coord_f(get_msg_arg_float(arg))
			case ARG_ENTITY: write_entity(get_msg_arg_int(arg))
			case ARG_STRING: {
				new text[64]
				get_msg_arg_string(arg, text, charsmax(text))
				write_string(text)
			}
		}
	}
	message_end()
}
