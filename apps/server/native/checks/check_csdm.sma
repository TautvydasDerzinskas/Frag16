// CSDM's guns (plugins/csdm.inc), as frag16_csdm.sma reads "csdm_guns <primary> <pistol>" from the web HUD: each
// name the HUD offers is known, "-" means none, and anything else is refused.
#include <amxmodx>
#include "csdm.inc"
#include "check.inc"

public plugin_init()
{
	register_plugin("Check: CSDM", "1.0", "Frag16 Server")
	check_expect("csdm knows each primary weapon")
	check_expect("csdm knows each pistol")
	check_expect("csdm takes - for none")
	check_expect("csdm refuses other names")
	check_expect("csdm names each gun in its menus")
}

public plugin_cfg()
{
	check_int("csdm knows each primary weapon", dm_primary("ak47") * 100 + dm_primary("sg550"), 0 * 100 + 17)
	check_int("csdm knows each pistol", dm_pistol("deagle") * 10 + dm_pistol("elite"), 0 * 10 + 5)
	check_int("csdm takes - for none", dm_primary("-") * 10 + dm_pistol("-"), -11)
	// A pistol isn't a primary weapon, nor the other way round; neither is a weapon with its classname's prefix.
	check_int("csdm refuses other names", dm_primary("deagle") + dm_pistol("ak47") + dm_primary("weapon_ak47"), -6)
	check_int("csdm names each gun in its menus", sizeof(DM_PRIMARY_NAMES) * 100 + sizeof(DM_PISTOL_NAMES),
		sizeof(DM_PRIMARY) * 100 + sizeof(DM_PISTOL))
}
