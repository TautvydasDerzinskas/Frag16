// The high ping kicker's rules (ping_kicker.sma), as pure functions its runtime check (checks/check_ping_kicker.sma)
// tests too.
#if defined _frag16_ping_kicker_included
	#endinput
#endif
#define _frag16_ping_kicker_included

// The settings' defaults, which the plugin's cvars start at: the highest ping in milliseconds a player may keep, the
// checks in a row above it that kick them, and the seconds between checks. Four checks 10 seconds apart warn a player
// three times and kick them 30 seconds after the first warning.
#define HP_MAX_PING 200
#define HP_CHECKS 4
#define HP_INTERVAL 10
// The most packet loss, in percent, a player may keep: 0 for no limit, which is the default.
#define HP_MAX_LOSS 0
// Seconds after joining, or after a map change, before a player is checked: pings jump while the map loads.
#define HP_GRACE 30

// What a check does about a player.
#define HP_NONE 0  // nothing: their connection is within the limits
#define HP_WARN 1  // warns them in chat
#define HP_KICK 2  // kicks them

// What counts against a player in a check, as flags.
#define HP_OVER_PING 1  // their ping is above the limit
#define HP_OVER_LOSS 2  // their packet loss is above the limit

// Whether a player is checked: admins and moderators (ADMIN_IMMUNITY) never are, nor anyone in their first HP_GRACE
// seconds. `seconds` is the time since they joined or the map changed.
stock bool:hp_checked(bool:immune, seconds)
{
	return !immune && seconds >= HP_GRACE
}

// What counts against a player in one check (HP_OVER_ flags, 0 for nothing): a ping above `maxPing`, and a packet loss
// above `maxLoss` percent when `maxLoss` is above 0.
stock hp_over(ping, loss, maxPing, maxLoss)
{
	new over = ping > maxPing ? HP_OVER_PING : 0
	if (maxLoss > 0 && loss > maxLoss)
		over |= HP_OVER_LOSS
	return over
}

// A player's checks in a row above the limits, after one more: one more when something counted against them (`over`,
// from hp_over), none once nothing did.
stock hp_strikes(strikes, over)
{
	return over ? strikes + 1 : 0
}

// What a check does with a player's checks in a row above the limits, out of the `checks` that kick them.
stock hp_action(strikes, checks)
{
	if (strikes < 1)
		return HP_NONE
	return strikes >= checks ? HP_KICK : HP_WARN
}

// Seconds until a warned player is kicked, if their connection stays above the limits.
stock hp_seconds_left(strikes, checks, interval)
{
	return max(checks - strikes, 0) * interval
}
