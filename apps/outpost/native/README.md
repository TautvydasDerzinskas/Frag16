# Outpost native plugin ports

These are local Apple Silicon adaptations, December 2026. Rebuild with `npm run build:amxx` from the project root. The build downloads pinned source revisions only. It never runs third-party precompiled plugins.

## Runtime checks

`checks/` holds Pawn plugins that test the runtime from inside a server. The build compiles them into `checks/` in the bundle, apart from the plugins Outpost installs. `npm run test:amxx --prefix apps/outpost` starts a headless server with every check and every module, and fails on any check that reports a failure or never reports, and on any check plugin that never loads. It copies the engine to a temporary folder first. Set `OUTPOST_ENGINE` and `GAME_DATA_DIR` when the engine isn't in `.cache/dev-server/engine` or the game data isn't in `server-data`.

## AMX Mod X core

Dynamic natives (`register_native`), which plugins use to share their APIs, normally run through x86 code that AMX Mod X writes at load time. The patch replaces it with a table of 1,024 compiled stubs, one per native, and returns the full 64-bit cell. The `check_natives_*` checks cover values, 64-bit cells, floats and by-reference parameters.

The fakemeta module builds from the same revision. The patch defines its smallest 64-bit cell and fixes a type mismatch in string lengths. `check_fakemeta` covers float, vector, integer and string entity fields, an engine call and a forward from the game. Private data offsets that plugins write as numbers are x86 values and are wrong here.

Ham Sandwich builds from the same revision. Upstream writes an x86 trampoline into each hooked virtual table slot. The patch puts a compiled entry point there instead, one per hook function, which finds the hook from the object's virtual table. Entry points for functions that return a `Vector` return it in registers, as ARM64 does. Floats and vectors passed between the game and Pawn are converted to and from 64-bit cells, where upstream cast a cell array to `float *`. The module SDK widens integer arguments to forwards into full cells, since a plain `int` leaves half of a variadic 64-bit slot undefined. `check_hamsandwich` covers integer, float and vector arguments, a changed parameter and `Vector` results from the game, a pre hook and a post hook. Ham's `get_pdata_cbase` natives take x86 offsets and are wrong here.

Outpost installs only the gamedata in `gamedata/`: a master file that lists the CS virtual function table. Upstream also lists entity, game rules and engine offsets, but those are x86 layouts. The patch sets the virtual table's `pev` offset to 8 for this build, where `CBaseEntity::pev` follows an 8-byte vtable pointer.

## Ultimate Sounds 1.7

Bmann_420, Dizzy and Hoboman. [Plugin thread](https://forums.alliedmods.net/showthread.php?t=66006) and [GPL source mirror](https://amxx.pl/topic/80981-ultimate-sounds-b%C5%82%C4%85d/). The port fixes buffer lengths and precache paths, skips bots for client audio, adds a round-start cue and uses new English translations. The source retains its GPL v2 or later notice and Half-Life exception.

The host supplied 12 audio files in `sounds/misc`. Outpost includes copies with the plugin's expected filenames under `sounds/`. The remaining three cues came from the public [GameKill server sound directory](https://gamekill.cz/cstrike/sound/misc/). The files are [megakill.wav](https://gamekill.cz/cstrike/sound/misc/megakill.wav) (installed as `megakill9.wav`), [ludacrisskill.wav](https://gamekill.cz/cstrike/sound/misc/ludacrisskill.wav) and [wickedsick.wav](https://gamekill.cz/cstrike/sound/misc/wickedsick.wav). Their mono PCM samples are unchanged. Metadata was stripped. The mirror does not establish that the recordings match the original forum attachment. Replace files in this directory before building to customize the pack. Check rights to the supplied recordings before distributing a build.

## StatsX and CSX

The AMX Mod X Development Team supplies StatsX, its language file, the CSX module and the CSStats ranking formula in the same pinned revision as the core. The build compiles both Pawn programs for 64-bit cells and places the score calculator in the data folder. CSX loads through `modules.ini`.

The patch uses the CS `ResetHUD` spawn message in place of the Ham Sandwich hook, defines the default HUD and chat options in the script and omits the optional Stats Configuration menu. The core converts engine cvar values to Pawn's 64-bit floating-point format for round and HUD timers. Each server keeps its own name-based rankings across launches.

## Zombie Plague 5.0 family

[Original mod](https://forums.alliedmods.net/showthread.php?p=636755) by MeRcyLeZZ and the ZP Dev Team. Based on GPL sources from DRON12261's [core](https://github.com/DRON12261/Zombie-Plague-Rise-of-the-Dead/blob/b1ab7aac80/amxmodx/scripting/sources/zp50/zp50_core.sma) and [Infection mode](https://github.com/DRON12261/Zombie-Plague-Rise-of-the-Dead/blob/b1ab7aac80/amxmodx/scripting/sources/zp50/zp50_gamemode_infection.sma). Outpost combines their player selection, alive counts and infection state into one Pawn script. The port uses standard team models with a green glow. Extra game modes, classes, menus, ammo packs, custom models and the third-party extension API are outside this port.

`infection.cpp` uses the ReGameDLL 5 hook-chain API from the AMX Mod X SDK plus three exported player functions in the FWGS Apple Silicon build. These callbacks are registered only when Infection initializes and detached on every map change. The script reports a load error if the required interface or exports are missing. See the bundled GPL and SDK notices under licenses.

## Warcraft 3 Frozen Throne 3.0.1

War3FT by Geesu (Pimp Daddy), Avanderik and YamiKaitou, from the [wc3mods/war3ft](https://github.com/wc3mods/war3ft) repository at revision [31aaf3e434](https://github.com/wc3mods/war3ft/tree/31aaf3e434aba9c2a869ef89da5c2885f47efbcb/war3ft) (May 2025). The repository has no licence file. `war3ft.sma` carries a GPL v2 or later notice with the Half-Life exception, which the patched sources keep. The GPL v2 text is in licenses. The build exports only the `war3ft` folder, applies `war3ft.patch` and bundles the language file, `wc3.css` and the configuration files. It ships none of the War3FT sounds, sprites or web statistics pages. The engine and fun modules come from the pinned AMX Mod X revision. The patched plugin source is in `source/native-sources.tar.gz`.

The port needs no fakemeta, Ham Sandwich or CStrike module. `war3.inc` stands in for the CStrike natives War3FT calls and tracks money, armour type, buy zone and defuse kit from the `Money`, `ArmorType` and `StatusIcon` messages. `war3.cpp` adds six `outpost_war3_*` natives to the core. They call five exported player functions in the FWGS Apple Silicon build for money, round respawn, shield checks and player models, and clear the damage inflictor where the plugin used `set_pev`. The core's TraceLine hook passes player-on-player traces to War3FT's `TRIGGER_TraceLine`, which can still turn a hit into a miss. These callbacks reset on every map change. The plugin stops with "Incompatible ReGameDLL interface" if an export is missing.

The `ResetHUD` message replaces the Ham Sandwich spawn hook. XP saving is off. The patch removes database setup, saving, pruning and the Steam ID check, and a native filter lets the plugin load without the SQL and Day of Defeat modules. XP lasts until a player leaves, the game restarts or the map changes, so keep `wc3_save_xp` at 0. Stock Half-Life sounds and sprites replace the War3FT media pack, and race and level icons are off. The patch also drops the admin and test console commands, PsychoStats logging and the `cl_minmodels` check. Night vision, silencer and burst-fire states are not restored after a respawn because they need private player data. The developer check prints the credits. The config saves by name, the version reads 3.0.1 and an entity loop no longer reads past the last entity. In the AMX Mod X patch, `show_menu` skips private CS menu offsets when no game data is loaded, and the engine module drops its x86 LightStyle detour and narrows 64-bit Pawn floats for vectors.
