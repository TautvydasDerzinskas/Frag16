# Outpost native plugin ports

These are local Apple Silicon adaptations, December 2026. Rebuild with `npm run build:amxx` from the project root. The build downloads pinned source revisions only. It never runs third-party precompiled plugins.

## Ultimate Sounds 1.7

Bmann_420, Dizzy and Hoboman. [Plugin thread](https://forums.alliedmods.net/showthread.php?t=66006) and [GPL source mirror](https://amxx.pl/topic/80981-ultimate-sounds-b%C5%82%C4%85d/). The port fixes buffer lengths and precache paths, skips bots for client audio, adds a round-start cue and uses new English translations. The source retains its GPL v2 or later notice and Half-Life exception.

The host supplied 12 audio files in `sounds/misc`. Outpost includes copies with the plugin's expected filenames under `sounds/`. The remaining three cues came from the public [GameKill server sound directory](https://gamekill.cz/cstrike/sound/misc/). The files are [megakill.wav](https://gamekill.cz/cstrike/sound/misc/megakill.wav) (installed as `megakill9.wav`), [ludacrisskill.wav](https://gamekill.cz/cstrike/sound/misc/ludacrisskill.wav) and [wickedsick.wav](https://gamekill.cz/cstrike/sound/misc/wickedsick.wav). Their mono PCM samples are unchanged. Metadata was stripped. The mirror does not establish that the recordings match the original forum attachment. Replace files in this directory before building to customize the pack. Check rights to the supplied recordings before distributing a build.

## StatsX and CSX

The AMX Mod X Development Team supplies StatsX, its language file, the CSX module and the CSStats ranking formula in the same pinned revision as the core. The build compiles both Pawn programs for 64-bit cells and places the score calculator in the data folder. CSX loads through `modules.ini`.

The patch uses the CS `ResetHUD` spawn message in place of the Ham Sandwich hook, defines the default HUD and chat options in the script and omits the optional Stats Configuration menu. The core converts engine cvar values to Pawn's 64-bit floating-point format for round and HUD timers. Each server keeps its own name-based rankings across launches.

## Zombie Plague 5.0 family

[Original mod](https://forums.alliedmods.net/showthread.php?p=636755) by MeRcyLeZZ and the ZP Dev Team. Based on GPL sources from DRON12261's [core](https://github.com/DRON12261/Zombie-Plague-Rise-of-the-Dead/blob/b1ab7aac80/amxmodx/scripting/sources/zp50/zp50_core.sma) and [Infection mode](https://github.com/DRON12261/Zombie-Plague-Rise-of-the-Dead/blob/b1ab7aac80/amxmodx/scripting/sources/zp50/zp50_gamemode_infection.sma). Outpost combines their player selection, alive counts and infection state into one Pawn script. The port uses standard team models with a green glow. Extra game modes, classes, menus, ammo packs, custom models and the third-party extension API are outside this port.

`infection.cpp` uses the ReGameDLL 5 hook-chain API from the AMX Mod X SDK plus three exported player functions in the FWGS Apple Silicon build. These callbacks are registered only when Infection initializes and detached on every map change. The script reports a load error if the required interface or exports are missing. See the bundled GPL and SDK notices under licenses.
