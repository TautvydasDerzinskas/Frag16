// Ham Sandwich on the Apple Silicon runtime: hooks on a game class's virtual functions, with integer, float and
// vector arguments, a changed parameter and Vector results, as Zombie Plague uses them.
#include <amxmodx>
#include <fakemeta>
#include <hamsandwich>
#include "check.inc"

new g_HealthEntity, g_HealthBits, Float:g_HealthAmount
new g_TraceEntity, Float:g_TraceDamage, Float:g_TraceDirection[3]
new bool:g_OverrideCenter, Float:g_CenterSeen[3], HamHook:g_CenterPost

public plugin_init()
{
	register_plugin("Check: hamsandwich", "1.0", "Frag16 Server")
	check_expect("hamsandwich entity argument")
	check_expect("hamsandwich integer argument")
	check_expect("hamsandwich float argument")
	check_expect("hamsandwich changed parameter")
	check_expect("hamsandwich vector argument")
	check_expect("hamsandwich vector result")
	check_expect("hamsandwich original vector result in a post hook")
	check_expect("hamsandwich vector result from a hook")
	RegisterHam(Ham_TakeHealth, "info_target", "on_take_health")
	RegisterHam(Ham_TraceAttack, "info_target", "on_trace_attack")
	RegisterHam(Ham_Center, "info_target", "on_center")
	g_CenterPost = RegisterHam(Ham_Center, "info_target", "on_center_post", 1)
}

public plugin_cfg()
{
	new ent = engfunc(EngFunc_CreateNamedEntity, engfunc(EngFunc_AllocString, "info_target"))
	if (!pev_valid(ent)) {
		check_fail("hamsandwich entity argument", "could not create an entity")
		return
	}

	// CBaseEntity::TakeHealth adds the amount up to max_health when the entity can take damage.
	set_pev(ent, pev_takedamage, DAMAGE_YES)
	set_pev(ent, pev_max_health, 1000.0)
	set_pev(ent, pev_health, 100.0)
	// A negative integer shows whether the forward got a whole 64-bit cell.
	new taken = ExecuteHamB(Ham_TakeHealth, ent, 10.0, -7)
	check_int("hamsandwich entity argument", g_HealthEntity, ent)
	check_int("hamsandwich integer argument", g_HealthBits, -7)
	check_float("hamsandwich float argument", g_HealthAmount, 10.0)
	new Float:health
	pev(ent, pev_health, health)
	if (taken == 1 && health == 125.0) check_pass("hamsandwich changed parameter")
	else check_fail("hamsandwich changed parameter", "returned %d, health %f, expected 1 and 125", taken, health)

	set_pev(ent, pev_takedamage, DAMAGE_NO)
	new trace = create_tr2()
	ExecuteHamB(Ham_TraceAttack, ent, 0, 5.0, Float:{1.0, 2.0, 3.0}, trace, DMG_BULLET)
	free_tr2(trace)
	if (g_TraceEntity == ent && g_TraceDamage == 5.0 && g_TraceDirection[0] == 1.0 && g_TraceDirection[1] == 2.0
		&& g_TraceDirection[2] == 3.0) {
		check_pass("hamsandwich vector argument")
	} else {
		check_fail("hamsandwich vector argument", "entity %d, damage %f, direction %f %f %f", g_TraceEntity,
			g_TraceDamage, g_TraceDirection[0], g_TraceDirection[1], g_TraceDirection[2])
	}

	// CBaseEntity::Center is the middle of the absolute bounds.
	set_pev(ent, pev_absmin, Float:{0.0, 0.0, 0.0})
	set_pev(ent, pev_absmax, Float:{10.0, 20.0, 30.0})
	new Float:center[3]
	ExecuteHamB(Ham_Center, ent, center)
	check_vector("hamsandwich vector result", center, Float:{5.0, 10.0, 15.0})
	check_vector("hamsandwich original vector result in a post hook", g_CenterSeen, Float:{5.0, 10.0, 15.0})

	// The last hook's result decides whether the set return value is used, so the post hook is turned off here.
	DisableHamForward(g_CenterPost)
	g_OverrideCenter = true
	ExecuteHamB(Ham_Center, ent, center)
	g_OverrideCenter = false
	check_vector("hamsandwich vector result from a hook", center, Float:{7.0, 8.0, 9.0})

	engfunc(EngFunc_RemoveEntity, ent)
}

public on_take_health(ent, Float:amount, bits)
{
	g_HealthEntity = ent
	g_HealthAmount = amount
	g_HealthBits = bits
	SetHamParamFloat(2, 25.0)
	return HAM_HANDLED
}

public on_trace_attack(ent, attacker, Float:damage, Float:direction[3], trace, bits)
{
	g_TraceEntity = ent
	g_TraceDamage = damage
	g_TraceDirection[0] = direction[0]
	g_TraceDirection[1] = direction[1]
	g_TraceDirection[2] = direction[2]
	// The test trace has no end position, so the game's own TraceAttack must not run.
	return HAM_SUPERCEDE
}

public on_center(ent)
{
	if (!g_OverrideCenter) return HAM_IGNORED
	SetHamReturnVector(Float:{7.0, 8.0, 9.0})
	return HAM_SUPERCEDE
}

public on_center_post(ent)
{
	GetOrigHamReturnVector(g_CenterSeen)
	return HAM_IGNORED
}

stock check_vector(const name[], const Float:value[3], const Float:expected[3])
{
	if (value[0] == expected[0] && value[1] == expected[1] && value[2] == expected[2]) check_pass(name)
	else check_fail(name, "got %f %f %f, expected %f %f %f", value[0], value[1], value[2], expected[0], expected[1],
		expected[2])
}
