// Calls the dynamic natives that check_natives_provider.sma registers.
#include <amxmodx>
#include "check.inc"

native check_add(a, b)
native Float:check_half(Float:value)
native check_fill(text[], length, &count)

public plugin_init()
{
	register_plugin("Check: dynamic native caller", "1.0", "Frag16 Server")
	check_expect("dynamic native returns a value")
	check_expect("dynamic native returns a full cell")
	check_expect("dynamic native returns a float")
	check_expect("dynamic native writes back")
}

public plugin_cfg()
{
	check_int("dynamic native returns a value", check_add(40, 2), 42)
	// Cells are 64-bit here, so the sum must not wrap at 32 bits on the way back.
	check_int("dynamic native returns a full cell", check_add(0x7FFFFFFF, 1) > 0 ? 1 : 0, 1)
	check_float("dynamic native returns a float", check_half(5.0), 2.5)
	new text[32], count
	check_fill(text, charsmax(text), count)
	if (equal(text, "zombie") && count == 42) check_pass("dynamic native writes back")
	else check_fail("dynamic native writes back", "got ^"%s^" and %d", text, count)
}
