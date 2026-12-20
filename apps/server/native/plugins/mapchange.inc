// A round can finish early. Preview the map at freeze time, but only call a round the last
// once the timer runs out. The last round ends when a team wins or the round is drawn, never
// on the round timer alone, and never while a planted bomb is ticking. An idle lobby and
// deathmatch have no round result to wait for.
enum { ROT_WAIT, ROT_SOON, ROT_LAST, ROT_CHANGE }

stock rotation_action(seconds, roundLength, bool:active, bool:continuous, bool:occupied, notice, warnedFor, bool:decided, bool:bombTicking)
{
	if (!occupied)
		return seconds <= 0 ? ROT_CHANGE : ROT_WAIT
	if (seconds <= 0) {
		if (notice == ROT_LAST)
			return decided ? ROT_CHANGE : ROT_WAIT
		if (bombTicking)
			return ROT_WAIT
		if (!continuous && active)
			return ROT_LAST
		if (notice == ROT_SOON && warnedFor >= 5)
			return ROT_CHANGE
	}
	if (notice == ROT_WAIT && (seconds <= 15 || (!continuous && seconds <= roundLength)))
		return ROT_SOON
	return ROT_WAIT
}
