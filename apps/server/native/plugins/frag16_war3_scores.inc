// Included by War3FT after its player data. StatusValue slots 65–96 are the public race and level
// of players 1–32. No XP, skills or items leave the plugin here.
#include "frag16_hud.inc"

#define WAR3_SCORE_BASE 64
#define WAR3_EMPTY -1

new g_ScoreMessage, g_SentScores[33][33]

frag16_scores_init()
{
	g_ScoreMessage = get_user_msgid("StatusValue")
	set_task(0.5, "frag16_scores_tick", _, _, _, "b")
}

frag16_scores_join(id)
{
	// A new occupant of this slot has heard none of the previous occupant's updates.
	arrayset(g_SentScores[id], WAR3_EMPTY, sizeof g_SentScores[])
}

public frag16_scores_tick()
{
	if (!WC3_Check()) return

	new scores[33]
	for (new p = 1; p <= MaxClients; p++) {
		if (!is_user_connected(p)) scores[p] = WAR3_EMPTY
		else if (p_data[p][P_RACE]) scores[p] = (p_data[p][P_RACE] << 4) | p_data[p][P_LEVEL]
		// Zero means connected but still choosing a race.
	}
	for (new id = 1; id <= MaxClients; id++) {
		if (!is_user_connected(id) || !frag16_web_hud(id)) continue
		for (new p = 1; p <= MaxClients; p++) {
			if (g_SentScores[id][p] == scores[p]) continue
			g_SentScores[id][p] = scores[p]
			frag16_send_slot(id, g_ScoreMessage, WAR3_SCORE_BASE + p, scores[p])
		}
	}
}
