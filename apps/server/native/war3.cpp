// Frag16 Server War3FT adapter. GPL-3.0-or-later.
// War3FT calls these natives in place of the 32-bit player offsets upstream writes. Calls into the game go through
// war3_game.cpp, which is compiled against the game library's own ReGameDLL headers.
#include "amxmodx.h"
#include "CGameConfigs.h"
#include <resdk/cstrike/regamedll_const.h>

extern "C" {
size_t war3_game_shield_offset();
void war3_game_account(void *player, int amount, bool track);
void war3_game_respawn(void *player);
bool war3_game_shield(void *player);
void war3_game_reset_model(void *player, bool c4);
}

namespace {
struct Game {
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
    // The calls fit only the game library war3_game.cpp was compiled for. Frag16 Server installs the gamedata only for
    // that library, so the shield flag must sit where the installed gamedata says.
    TypeDescription shield;
    if (!CommonConfig || !CommonConfig->GetOffsetByClass("CBasePlayer", "m_bOwnsShield", &shield) ||
        shield.fieldOffset < 0 || size_t(shield.fieldOffset) != war3_game_shield_offset()) return 0;
    game.trace = registerForward("TRIGGER_TraceLine", ET_STOP, FP_CELL, FP_CELL, FP_CELL, FP_DONE);
    game.active = game.trace >= 0;
    return game.active;
}

cell account(AMX *, cell *args) {
    auto p = client(args[1]);
    if (!p) return 0;
    war3_game_account(p->pvPrivateData, args[2], args[3] != 0);
    return 1;
}
cell respawn(AMX *, cell *args) {
    auto p = client(args[1]);
    if (!p) return 0;
    war3_game_respawn(p->pvPrivateData);
    return 1;
}
cell shield(AMX *, cell *args) {
    auto p = client(args[1]);
    return p && war3_game_shield(p->pvPrivateData);
}
cell model(AMX *amx, cell *args) {
    auto p = client(args[1]);
    if (!p) return 0;
    int len;
    auto name = get_amxstring(amx, args[2], 0, len);
    if (!len) {
        war3_game_reset_model(p->pvPrivateData, (p->v.weapons & (1 << WEAPON_C4)) != 0);
    } else if (len < 32) {
        // As the game's SetClientUserInfoModel does: the userinfo key, written only when it changes.
        auto info = g_engfuncs.pfnGetInfoKeyBuffer(p);
        if (strcmp(g_engfuncs.pfnInfoKeyValue(info, "model"), name) != 0)
            g_engfuncs.pfnSetClientKeyValue(ENTINDEX(p), info, "model", name);
    }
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
    {"frag16_war3_enable", enable},
    {"frag16_war3_account", account},
    {"frag16_war3_respawn", respawn},
    {"frag16_war3_shield", shield},
    {"frag16_war3_model", model},
    {"frag16_war3_clear", clearInflictor},
    {nullptr, nullptr}
};
