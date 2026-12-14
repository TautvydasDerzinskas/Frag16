// The blood plugin's rules (frag16_blood.sma), as pure functions its runtime check (checks/check_blood.sma) tests too.
#if defined _frag16_blood_included
	#endinput
#endif
#define _frag16_blood_included

#include <message_const>

// A player's choice, from their userinfo _blood: blood off, blood on, or the server's choice.
#define BLOOD_OFF 0
#define BLOOD_ON 1
#define BLOOD_SERVER -1

// What happens to a blood message.
#define BLOOD_PASS 0   // it goes out as the game sent it: everyone it reaches wants blood
#define BLOOD_DROP 1   // it goes nowhere: no one wants blood
#define BLOOD_SPLIT 2  // a copy goes to each player who wants blood

// The decal list holds at most this many; the HIGH temp entities number them from 256.
#define BLOOD_MAX_DECALS 512

// Blood stains in decals.wad, Half-Life's and Counter-Strike's alike. The engine numbers decals in its own order, so the
// plugin looks each one up by name.
stock const BLOOD_DECALS[][] = {
	"{blood1", "{blood2", "{blood3", "{blood4", "{blood5", "{blood6", "{blood7", "{blood8",
	"{bigblood1", "{bigblood2",
	"{bloodhand1", "{bloodhand2", "{bloodhand3", "{bloodhand4", "{bloodhand5", "{bloodhand6",
	"{yblood1", "{yblood2", "{yblood3", "{yblood4", "{yblood5", "{yblood6"
}

// A player's choice from their userinfo _blood: "0" or "1", and anything else (unset) leaves it to the server.
stock blood_choice(const value[])
{
	if (equal(value, "0")) return BLOOD_OFF
	if (equal(value, "1")) return BLOOD_ON
	return BLOOD_SERVER
}

// Whether a player with `choice` sees blood, on a server whose own choice is `server` (frag16_blood).
stock bool:blood_wanted(choice, server)
{
	return choice == BLOOD_SERVER ? server != 0 : choice == BLOOD_ON
}

// The temp entities that are blood whatever they show: a spray with drips, and blood particles.
stock bool:blood_effect(type)
{
	return type == TE_BLOODSPRITE || type == TE_BLOOD || type == TE_BLOODSTREAM
}

// The temp entities that paint a decal numbered by their 5th argument, a stain among them.
stock bool:decal_effect(type)
{
	return type == TE_DECAL || type == TE_DECALHIGH || type == TE_WORLDDECAL || type == TE_WORLDDECALHIGH
}

// The decal a decal temp entity paints, from the byte it sends.
stock decal_number(type, value)
{
	return type == TE_DECALHIGH || type == TE_WORLDDECALHIGH ? value + 256 : value
}

// What to do with a blood message `players` people could get, `wanting` of whom want blood. Bots get no messages and
// aren't counted.
stock blood_route(wanting, players)
{
	if (wanting == players) return BLOOD_PASS
	if (wanting == 0) return BLOOD_DROP
	return BLOOD_SPLIT
}

// Whether a message sent this way reaches only the players near `origin` (MSG_PVS and MSG_PAS, reliable or not).
stock bool:blood_nearby(dest)
{
	return dest == MSG_PVS || dest == MSG_PAS || dest == MSG_PVS_R || dest == MSG_PAS_R
}

// Whether a message sent this way must arrive (MSG_ALL, MSG_ONE and the reliable MSG_PVS_R and MSG_PAS_R).
stock bool:blood_reliable(dest)
{
	return dest == MSG_ALL || dest == MSG_ONE || dest == MSG_PVS_R || dest == MSG_PAS_R
}
