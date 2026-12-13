// Reporting for the runtime checks in this folder. tests/amxx-runtime.ts starts a headless server with these plugins
// and reads the lines: every check announces itself with check_expect() in plugin_init, then reports once. The first
// check_expect() also names the plugin file (see check_loaded), so a plugin that never loads fails the run.
#if defined _outpost_check_included
	#endinput
#endif
#define _outpost_check_included

// Names this plugin's file once. A plugin with no checks of its own calls it from plugin_init.
stock check_loaded()
{
	static bool:loaded
	if (!loaded) {
		loaded = true
		new file[64]
		get_plugin(-1, file, charsmax(file))
		server_print("[check] loaded %s", file)
	}
}

stock check_expect(const name[])
{
	check_loaded()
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
	// Cells are 64-bit, but %d prints only the low 32 bits, so a wrong upper half is reported on its own.
	if (value == expected) check_pass(name)
	else if ((value >> 32) != (expected >> 32)) check_fail(name, "got %d with upper half %d, expected %d", value, value >> 32, expected)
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
