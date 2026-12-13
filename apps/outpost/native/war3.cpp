// Outpost War3FT adapter. GPL-3.0-or-later.
// ReGameDLL methods avoid the private, 32-bit player offsets in AMXX CStrike.
#include "amxmodx.h"
#include <resdk/cstrike/regamedll_api.h>
#include <dlfcn.h>

namespace {
struct Game {
    void (*account)(void *, int, RewardType, bool);
    void (*respawn)(void *);
    bool (*shield)(void *);
    void (*setModel)(void *, char *, char *);
    void (*resetModel)(void *, int);
    int trace;
    bool active;
} game;

edict_t *client(cell id) {
    if (!game.active || id < 1 || id > gpGlobals->maxClients) return nullptr;
    auto p = GET_PLAYER_POINTER_I(id);
    return p->ingame && p->pEdict && p->pEdict->pvPrivateData ? p->pEdict : nullptr;
}

cell enable(AMX *, cell *) {
    if (game.active) return 1;
    // The game library (cs_arm64.dylib, cs_amd64.so), which exports these CBasePlayer methods. The system names the
    // library that holds one of its functions, so no path has to match the one Metamod loaded it by.
    auto spawn = gpGamedllFuncs && gpGamedllFuncs->dllapi_table ? gpGamedllFuncs->dllapi_table->pfnSpawn : nullptr;
    Dl_info info;
    auto lib = spawn && dladdr(reinterpret_cast<void *>(spawn), &info) ? dlopen(info.dli_fname, RTLD_NOW | RTLD_NOLOAD) : nullptr;
    if (!lib) return 0;
    game.account = reinterpret_cast<decltype(game.account)>(dlsym(lib, "_ZN11CBasePlayer10AddAccountEi10RewardTypeb"));
    game.respawn = reinterpret_cast<decltype(game.respawn)>(dlsym(lib, "_ZN11CBasePlayer12RoundRespawnEv"));
    game.shield = reinterpret_cast<decltype(game.shield)>(dlsym(lib, "_ZN11CBasePlayer9HasShieldEv"));
    game.setModel = reinterpret_cast<decltype(game.setModel)>(dlsym(lib, "_ZN11CBasePlayer22SetClientUserInfoModelEPcS0_"));
    game.resetModel = reinterpret_cast<decltype(game.resetModel)>(dlsym(lib, "_ZN11CBasePlayer14SetPlayerModelEi"));
    dlclose(lib);
    if (!game.account || !game.respawn || !game.shield || !game.setModel || !game.resetModel) return 0;
    game.trace = registerForward("TRIGGER_TraceLine", ET_STOP, FP_CELL, FP_CELL, FP_CELL, FP_DONE);
    game.active = game.trace >= 0;
    return game.active;
}

cell account(AMX *, cell *args) {
    auto p = client(args[1]);
    if (!p) return 0;
    game.account(p->pvPrivateData, args[2], RT_NONE, args[3] != 0);
    return 1;
}
cell respawn(AMX *, cell *args) {
    auto p = client(args[1]);
    if (!p) return 0;
    game.respawn(p->pvPrivateData);
    return 1;
}
cell shield(AMX *, cell *args) {
    auto p = client(args[1]);
    return p && game.shield(p->pvPrivateData);
}
cell model(AMX *amx, cell *args) {
    auto p = client(args[1]);
    if (!p) return 0;
    int len;
    auto name = get_amxstring(amx, args[2], 0, len);
    if (!len) game.resetModel(p->pvPrivateData, (p->v.weapons & (1 << WEAPON_C4)) != 0);
    else if (len < 32) game.setModel(p->pvPrivateData, g_engfuncs.pfnGetInfoKeyBuffer(p), name);
    return 1;
}
cell clearInflictor(AMX *, cell *args) {
    auto p = client(args[1]);
    if (p) p->v.dmg_inflictor = nullptr;
    return p != nullptr;
}
}

void war3Trace(edict_t *source, TraceResult *result) {
    if (!game.active || !result->pHit || !(result->pHit->v.flags & (FL_CLIENT | FL_FAKECLIENT))) return;
    int from = ENTINDEX(source), to = ENTINDEX(result->pHit);
    if (from != to && client(from) && client(to) &&
        executeForwards(game.trace, cell(from), cell(to), cell(result->iHitgroup)) == 1)
        result->flFraction = 1.0f;
}

void detachWar3() { game = {}; }

AMX_NATIVE_INFO war3Natives[] = {
    {"outpost_war3_enable", enable},
    {"outpost_war3_account", account},
    {"outpost_war3_respawn", respawn},
    {"outpost_war3_shield", shield},
    {"outpost_war3_model", model},
    {"outpost_war3_clear", clearInflictor},
    {nullptr, nullptr}
};
