// Registers dynamic natives for check_natives_caller.sma, the way Zombie Plague's plugins share their APIs.
#include <amxmodx>

public plugin_natives()
{
	register_library("outpost_check")
	register_native("check_add", "native_add")
	register_native("check_half", "native_half")
	register_native("check_fill", "native_fill")
}

public plugin_init()
{
	register_plugin("Check: dynamic native provider", "1.0", "Outpost")
}

public native_add(plugin, params)
{
	return get_param(1) + get_param(2)
}

public Float:native_half(plugin, params)
{
	return get_param_f(1) / 2.0
}

// check_fill(text[], length, &count): writes a name and a number back to the caller.
public native_fill(plugin, params)
{
	set_string(1, "zombie", get_param(2))
	set_param_byref(3, 42)
	return 1
}
