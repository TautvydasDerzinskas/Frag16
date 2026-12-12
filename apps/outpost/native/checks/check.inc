// Reporting for the runtime checks in this folder. tests/amxx-runtime.ts starts a headless server with these plugins
// and reads the lines: every check announces itself with check_expect() in plugin_init, then reports once.
#if defined _outpost_check_included
	#endinput
#endif
#define _outpost_check_included

stock check_expect(const name[])
{
	server_print("[check] expect %s", name)
}

stock check_pass(const name[])
{
	server_print("[check] pass %s", name)
}

stock check_fail(const name[], const detail[], any:...)
{
	new text[192]
	vformat(text, charsmax(text), detail, 3)
	server_print("[check] fail %s: %s", name, text)
}

stock check_int(const name[], value, expected)
{
	if (value == expected) check_pass(name)
	else check_fail(name, "got %d, expected %d", value, expected)
}

stock check_float(const name[], Float:value, Float:expected, Float:tolerance = 0.001)
{
	if (floatabs(value - expected) <= tolerance) check_pass(name)
	else check_fail(name, "got %f, expected %f", value, expected)
}

stock check_string(const name[], const value[], const expected[])
{
	if (equal(value, expected)) check_pass(name)
	else check_fail(name, "got ^"%s^", expected ^"%s^"", value, expected)
}
