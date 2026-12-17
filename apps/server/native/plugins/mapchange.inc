// A round can finish early. Preview the map at freeze time, but only call a round the last
// once the timer runs out. An idle lobby and deathmatch have no Round_End to wait for.
enum { ROT_WAIT, ROT_SOON, ROT_LAST, ROT_CHANGE }

stock rotation_action(seconds, roundLength, bool:active, bool:continuous, bool:occupied, notice, warnedFor)
{
	if (!occupied)
		return seconds <= 0 ? ROT_CHANGE : ROT_WAIT
	if (seconds <= 0) {
		if (notice == ROT_LAST)
			return active ? ROT_WAIT : ROT_CHANGE
		if (!continuous && active)
			return ROT_LAST
		if (notice == ROT_SOON && warnedFor >= 5)
			return ROT_CHANGE
	}
	if (notice == ROT_WAIT && (seconds <= 15 || (!continuous && seconds <= roundLength)))
		return ROT_SOON
	return ROT_WAIT
}
