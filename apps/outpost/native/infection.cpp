// Outpost's Apple Silicon adapter for Zombie Plague. GPL-3.0-or-later.
// ReGameDLL exposes versioned hook chains. Use its exported player methods
// for the operations missing from AMXX core, without reading private offsets.
#include "amxmodx.h"
#include <resdk/cstrike/regamedll_api.h>
#include <dlfcn.h>

namespace {
IReGameHookchains *chains;
void (*switchTeam)(CBasePlayer *);
void (*removeItems)(CBasePlayer *, int);
CBaseEntity *(*giveItem)(CBasePlayer *, const char *);
int damageForward;
bool infected[33];

CPlayer *player(int id) {
    if (id < 1 || id > gpGlobals->maxClients || id > 32) return nullptr;
    auto p = GET_PLAYER_POINTER_I(id);
    return p->ingame && p->pEdict && p->pEdict->pvPrivateData ? p : nullptr;
}

int indexOf(CBasePlayer *entity) {
    for (int id = 1; id <= gpGlobals->maxClients; ++id) {
        auto p = player(id);
        if (p && p->pEdict->pvPrivateData == entity) return id;
    }
    return 0;
}

BOOL onDamage(IReGameHook_CBasePlayer_TakeDamage *chain, CBasePlayer *target,
              entvars_t *inflictor, entvars_t *attacker, float &amount, int type) {
    if (attacker && attacker->pContainingEntity && amount > 0) {
        int id = indexOf(target);
        int source = ENTINDEX(attacker->pContainingEntity);
        if (id && id != source && player(source) &&
            executeForwards(damageForward, cell(id), cell(source)) == 1) return FALSE;
    }
    return chain->callNext(target, inflictor, attacker, amount, type);
}

BOOL canPickUp(IReGameHook_CSGameRules_CanHavePlayerItem *chain, CBasePlayer *p, CBasePlayerItem *item) {
    if (infected[indexOf(p)]) return FALSE;
    return chain->callNext(p, item);
}

cell enable(AMX *, cell *) {
    if (chains) return 1;
    auto library = dlopen("cstrike/dlls/cs_arm64.dylib", RTLD_NOW | RTLD_NOLOAD);
    if (!library) return 0;
    auto factory = reinterpret_cast<void *(*)(const char *, int *)>(dlsym(library, "CreateInterface"));
    auto api = factory ? static_cast<IReGameApi *>(factory(VRE_GAMEDLL_API_VERSION, nullptr)) : nullptr;
    switchTeam = reinterpret_cast<decltype(switchTeam)>(dlsym(library, "_ZN11CBasePlayer10SwitchTeamEv"));
    removeItems = reinterpret_cast<decltype(removeItems)>(dlsym(library, "_ZN11CBasePlayer14RemoveAllItemsEi"));
    giveItem = reinterpret_cast<decltype(giveItem)>(dlsym(library, "_ZN11CBasePlayer13GiveNamedItemEPKc"));
    dlclose(library); // Metamod owns the game module for the rest of the map.
    if (!api || api->GetMajorVersion() != REGAMEDLL_API_VERSION_MAJOR ||
        api->GetMinorVersion() < REGAMEDLL_API_VERSION_MINOR || !switchTeam || !removeItems || !giveItem) return 0;
    chains = api->GetHookchains();
    if (!chains) return 0;
    damageForward = registerForward("zp_on_damage", ET_STOP, FP_CELL, FP_CELL, FP_DONE);
    chains->CBasePlayer_TakeDamage()->registerHook(onDamage);
    chains->CSGameRules_CanHavePlayerItem()->registerHook(canPickUp);
    return 1;
}

cell role(AMX *, cell *args) {
    int id = args[1];
    if (!chains || id < 1 || id > 32) return 0;
    infected[id] = false;
    auto p = player(id);
    if (p) {
        auto &vars = p->pEdict->v;
        vars.renderfx = kRenderFxNone;
        vars.renderamt = 0;
        vars.rendercolor = Vector(0, 0, 0);
    }
    if (args[2] == 0) return 1;
    if (!p || !p->IsAlive()) return 0;
    bool zombie = args[2] == 1;
    auto entity = static_cast<CBasePlayer *>(p->pEdict->pvPrivateData);
    const char *team = p->team.chars();
    if (strcmp(team, "CT") && strcmp(team, "TERRORIST")) return 0;
    if (zombie != (strcmp(team, "TERRORIST") == 0)) switchTeam(entity);
    if (zombie) {
        removeItems(entity, FALSE);
        giveItem(entity, "weapon_knife");
        auto &vars = p->pEdict->v;
        vars.health = args[3] == 1 ? 3600 : 1800;
        vars.armorvalue = 0;
        vars.renderfx = kRenderFxGlowShell;
        vars.renderamt = 12;
        vars.rendercolor = Vector(40, 220, 95);
        infected[id] = true;
    }
    return 1;
}
}

void detachInfection() {
    if (!chains) return;
    chains->CBasePlayer_TakeDamage()->unregisterHook(onDamage);
    chains->CSGameRules_CanHavePlayerItem()->unregisterHook(canPickUp);
    chains = nullptr;
    memset(infected, 0, sizeof(infected));
}

AMX_NATIVE_INFO infectionNatives[] = {
    {"outpost_zp_enable", enable},
    {"outpost_zp_role", role},
    {nullptr, nullptr}
};
