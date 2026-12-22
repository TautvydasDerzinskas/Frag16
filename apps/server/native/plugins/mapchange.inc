// A round can finish early. Preview the map at freeze time, but only call a round the last
// once the timer runs out. The last round ends when a team wins or the round is drawn, never
// on the round timer alone, and never while a planted bomb is ticking. The next round then starts
// with everyone frozen, and the map changes during that freeze. An idle lobby has no round to wait
// for, and deathmatch has none at all: it freezes for the last seconds on the clock.
enum { ROT_WAIT, ROT_SOON, ROT_LAST, ROT_FREEZE, ROT_CHANGE }

// How long everyone is frozen before the map changes, how long before that Frag16 clients are told to
// disconnect, and how long the "soon" notice is up before anything happens.
#define FREEZE_SECONDS 5
#define LEAVE_SECONDS 1
#define NOTICE_SECONDS 5

// The new state, or ROT_WAIT to stay in this one. From ROT_FREEZE on, the plugin's timers take over.
// `newRound` is true only as a round starts; `stalled`, once the round that should follow is overdue.
stock rotation_action(seconds, roundLength, bool:active, bool:continuous, bool:occupied, notice, warnedFor, bool:decided, bool:bombTicking, bool:newRound = false, bool:stalled = false)
{
	if (notice >= ROT_FREEZE)
		return ROT_WAIT
	if (!occupied)
		return seconds <= 0 ? ROT_CHANGE : ROT_WAIT
	if (continuous) {
		if (notice == ROT_WAIT)
			return seconds <= 15 ? ROT_SOON : ROT_WAIT
		return seconds <= FREEZE_SECONDS && warnedFor >= NOTICE_SECONDS ? ROT_FREEZE : ROT_WAIT
	}
	if (notice == ROT_LAST) {
		if (newRound)
			return ROT_FREEZE
		return decided && stalled ? ROT_CHANGE : ROT_WAIT
	}
	if (seconds <= 0) {
		if (bombTicking)
			return ROT_WAIT
		// The clock ran out between two rounds. Without the notice (after a warmup), this round is the last.
		if (newRound && notice == ROT_SOON)
			return ROT_FREEZE
		if (active && !decided)
			return ROT_LAST
		if (notice == ROT_SOON && warnedFor >= NOTICE_SECONDS && stalled)
			return ROT_CHANGE
	}
	if (notice == ROT_WAIT && (seconds <= 15 || seconds <= roundLength))
		return ROT_SOON
	return ROT_WAIT
}

// Whether the next round is overdue, `waited` seconds after the last one ended.
stock bool:rotation_stalled(waited, Float:restartDelay)
{
	return waited >= floatround(restartDelay, floatround_ceil) + 5
}
