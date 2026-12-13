// Frag16 Server War3FT adapter, game side. GPL-3.0-or-later.
// Compiled against ReGameDLL's headers at the revision the game library was built from, with that build's definitions
// (native/build.py), so each call takes the game's own virtual table slots and member layout on every system. It
// shares no header with AMX Mod X: war3.cpp reaches it only through these C functions.
#include "precompiled.h"

extern "C" {

// Where the game keeps the shield flag, for war3.cpp to compare with the installed gamedata.
size_t war3_game_shield_offset()
{
    return offsetof(CBasePlayer, m_bOwnsShield);
}

void war3_game_account(void *player, int amount, bool track)
{
    static_cast<CBasePlayer *>(player)->CSPlayer()->AddAccount(amount, RT_NONE, track);
}

void war3_game_respawn(void *player)
{
    static_cast<CBasePlayer *>(player)->RoundRespawn();
}

bool war3_game_shield(void *player)
{
    return static_cast<CBasePlayer *>(player)->m_bOwnsShield;
}

void war3_game_reset_model(void *player, bool c4)
{
    static_cast<CBasePlayer *>(player)->CSPlayer()->SetPlayerModel(c4);
}

}
