# Frag16 Self-hosted Server

Frag16 Self-hosted Server (Frag16 Server for short) is an Electron desktop manager for one native Counter-Strike 1.6 dedicated server on your computer, a trusted LAN or the internet. It uses Xash3D FWGS and the matching CS server module, with no Steam client, Steam login or remote administration service. The same server and its controls also come as a Docker image with a web page (see [Docker](#docker)).

Counter-Strike: Source support is deferred. Its [dedicated server](https://steamdb.info/app/232330/depots/) targets Windows and Linux, and we have not verified a Steam-free option for players.

## On this Mac

Open `~/Applications/Frag16 Self-hosted Server.app` and click **Start server**. The first profile uses `de_dust2`, 22 slots and UDP port 27015. The app waits for an actual server query reply before showing **Online**. Click the address to copy it.

The profile points to `server-data/` in this workspace. Keep that folder in place or select its new location in Settings. The one-time host setup retrieved the shared data for dedicated server app 90 from Valve using anonymous access outside Frag16 Server. The downloader and game data are excluded from the build. Do not distribute the local data with the app.

## Running in the background

On macOS, click the arrow beside **Settings**, minimize the window, or close it. Frag16 Server moves to the menu bar and hides its Dock icon. The server, map timer and status checks stay active while the Mac is awake. The hidden dashboard pauses its clock and receives the latest logs and status when restored.

Click the crosshair and server icon in the menu bar to check the current map and player count, start or stop hosting, copy the address, or choose **Show Frag16 Server**. Opening the application again also restores the same window. Choose **Quit Frag16 Server** to shut down the server and exit. On Windows and Linux, the corresponding menu is in the system tray. On a Linux desktop that shows no status icons, open Frag16 Server again to bring its window back.

## New installations

1. Open **Set up server** and choose **Install engine**. Frag16 Server downloads the current [Xash3D FWGS](https://github.com/FWGS/xash3d-fwgs/releases/tag/continuous) and [CS16Client](https://github.com/FWGS/cs16-client/releases/tag/continuous) builds from GitHub. It checks each archive against the SHA-256 digest in the release metadata and extracts the runtime into the app's per-user storage. The engine is reused on subsequent starts.
2. Choose **Browse** and select a trusted game-data folder containing both `valve/` and `cstrike/`. Checks include `valve/gfx.wad`, `cstrike/liblist.gam` and the selected map files in `cstrike/maps/` (a map of the map pack comes with the app instead). The engine mounts this folder through its read-only search path. It can execute game configuration from there, so use a trusted installation.
3. Save settings, then click **Start server**. Click **Stop server** to stop hosting.

Frag16 Server is tested on Apple Silicon macOS, and in CI on x64 Linux and Windows: its unit and desktop tests, then a real server with bots and AMX Mod X's in-server checks. The macOS build is ad-hoc signed for local use and has not been notarized. The package also defines Intel macOS runtime paths, which are untested. The installer uses the OS tar utility, including support for 7z on Windows.

## Hosting and joining

- **Settings** has three sections: **General**, **Game rules** and **Bots**. General changes the server name live. Stop hosting to change player capacity, startup map, network, UDP port or game folder.
- **Map** selects a startup map while offline. While online it switches maps immediately for everyone, leaving the startup setting intact.
- **Players** shows names, scores and connected times returned by the engine. Refreshes run every two seconds. A server may withhold the detailed roster.
- **Maps** come from the game and from Frag16's map pack ([frag16-maps](https://github.com/TautvydasDerzinskas/frag16-maps)), which the app ships: community maps such as `de_mirage`, `de_alps` and `cs_rio`, with the files they need. Zombie Plague's `zm_` maps show only on a server running Zombie Plague, and GunGame's `gg_` maps only on one running GunGame, where they come first; a new server of either mode starts on them. A few maps every server offers suit a mode: `de_pripyat` on Zombie Plague, `cs_deathmatch` and `de_dust2_xmas` on GunGame. Turning a mode off moves the server off its maps: the startup map becomes the new mode's first, and the rotation drops the maps it no longer offers. The engine reads the pack through `engine-v1/cstrike_downloads`, a link the app makes at each start, so the pack is never copied into an engine or the game folder, and the game's own files always come first. The in-game admin menu offers the same maps.
- **Re-fetch maps** in **Settings → General** downloads the full latest [map pack release](https://github.com/TautvydasDerzinskas/frag16-maps/releases/latest), even if you have that version. In Docker you can also do this from the server list, under **Frag16 map pack**. One download serves every server in the container. Frag16 checks for new packs at startup and every six hours. When a newer version is available, the button highlights **Update maps**.
- A refresh verifies the archive size and SHA-256, replaces matching files and keeps maps and supporting files omitted from the new release. If it fails, the existing pack stays in use. The refreshed pack lives in `map-packs/` in the desktop app's user data or in `/data/map-packs/` in Docker. Stopped servers pick it up immediately. Running servers keep their files for the current session, so restart each when convenient to switch.
- **One address, many players.** Every web player comes from one address, the host's own bridge, as a school's or a household's players do, so the server never limits players by address: any number load at once (`sv_connect_max_per_ip 0`), and kicks, bans and the vote kick's waits go by the web client's secret, the Xash3D ID or the name. Only server browsers' queries are limited per address (`sv_query_rate_limit 4`), which keeps the server from being used to flood someone with replies. Two players don't keep one name either: the engine numbers the second (`Tom (1)`).
- **Map downloads.** A player whose game lacks a map's files downloads them from the server as they join. The engine's own transfer runs at about 35 KB/s and holds up the server on a large file, so while the server is online the app also serves those files over HTTP on the shared TCP port, and names that address as the server's `sv_downloadurl`: a map's files then take seconds. It serves only files a game client loads (maps, models, sounds, sprites, graphics, overviews, resources and texture WADs) from the engine's own `cstrike` folder and the map pack, never Valve's game data, settings or plugin code. The address is `127.0.0.1` for **This computer only**, the computer's LAN address for **Local network**, and for a listed server the public address frag16.com saw it register from. A game that can't reach it downloads from the server as before. If another program holds the TCP port, the console says so and the engine sends the files itself.
- **Files for Frag16's game client.** On the same port, `GET /servers/<gamePort>/frag16/files` lists the server's own files a game may download (sounds, models, sprites and maps its plugins add, in those folders of the engine's `cstrike` folder) with their sizes and SHA-256, and the map pack's archive hash. Frag16's game client reads it before it joins and fetches the files it lacks from the downloads above, so it doesn't wait on the engine's own transfer. The list is walked again at most every 10 seconds, and a file is hashed again only once it changes.
- **Map rotation** lets you add, remove and reorder maps. Pick different maps, set 1–180 minutes per entry, enable **Auto-rotate** and save. Changes restart the current timer. Rotation uses elapsed time even on an empty server and can interrupt a round. A map outside the pool runs for 20 minutes before the first entry. The final entry loops to the first.
- **Console** displays the last 500 lines. Type `help` for the supported commands. Engine startup can log an unknown `room_type` variable while loading a map. The server status comes from its UDP response.
- **Network** in Settings decides who can join. **This computer only** binds IPv4 loopback. **Local network (LAN)** binds all IPv4 interfaces with LAN mode on (`sv_lan 1`, which turns away addresses outside private networks) and public listing off. Use a trusted network. On multi-interface hosts verify the displayed private IP is on the players' subnet. **Internet, listed publicly** binds all interfaces too, turns LAN mode off and sends heartbeats to Xash3D's master servers (`public 1`), so the server shows in Xash3D clients' internet server list and anyone can join. While it's online it is also on [frag16.com's server list](https://frag16.com/servers): the app registers it when it comes online and takes it off when it stops, and frag16.com lists it only after reaching it on the shared TCP port, where the app answers with the server's name, map and player count. The dock under the address says whether it's listed, or why not. Players outside your network reach it once the ports below reach this computer.

Players need their own compatible game content and [Xash3D FWGS with CS16Client](https://github.com/FWGS/cs16-client#installation). In the client console, enter `connect 127.0.0.1:27015` on this computer or substitute the host's LAN address and selected port. There is no Steam login in the server workflow. Compatibility with arbitrary GoldSrc clients is unverified.

### Direct browser play

Both desktop and Docker hosts share a single services port across all games. Forward UDP for each native game
(27015 by default) and **27023 on TCP and UDP** for status checks, downloads and direct browser play.
`FRAG16_SERVICES_PORT` changes the shared number. Keep the admin page separate.

The public play page loads the engine from frag16.com. First-time browser players download game data, map files
and plugin resources from the host over WebTransport. The server generates and rotates its own certificates.
Your upload bandwidth affects join times. See [web play](../browser-client/README.md) for details.

## Updates

Frag16 Server checks for a new release when it starts and every 6 hours. Its own process asks GitHub's API for the repository's releases (`api.github.com/repos/TautvydasDerzinskas/Frag16/releases`, no sign-in, drafts and pre-releases skipped), never the window or the browser. It sends the last answer's ETag, so an unchanged list doesn't count toward GitHub's 60 requests an hour per address, and **Check now** asks at most once a minute. The last answer, and the newest release the host has seen, are kept in `updates.json` beside the settings (the app's user data, or `/data` in Docker).

The version at the end of the status bar says whether this is the newest release, and the bell in the header lights up for releases the host hasn't seen, up to five, including ones not installed yet. A new install starts at its own version, so earlier releases aren't new to it. Both open **Updates**: the version check, how to update this install, then each release's notes as semantic-release wrote them on GitHub (breaking changes, features, speed-ups, fixes and reverts). Opening it marks every release seen, for every browser on a Docker server. With no answer within 10 seconds, as on a server offline or on a LAN, it says it couldn't check, in grey, and still shows the notes it read before. A local build (`dev`, or 0.0.0) has no version to compare.

Frag16 Server never updates itself.

- **Desktop app:** **Updates** offers this system's installer from the newest release, opened in the browser. Quit the app, which stops the server, and install the new one over it: on macOS drag it into Applications (the first open needs right-click › **Open** again, as the app isn't notarized); on Windows run the installer; on Linux put the new AppImage in place of the old one and make it executable. The server's settings, engine and admins stay in the app's user data.
- **Docker** — Before upgrading an older installation, replace the game TCP range with `27023:27023/tcp` and `27023:27023/udp`. Keep the game UDP and control page mappings. For public servers, forward both protocols on port 27023. Then run `docker compose pull && docker compose up -d`. With `docker run`, pull `ghcr.io/tautvydasderzinskas/frag16-server`, remove the container and run it again with the updated ports and the same `/data` volume.

## Game rules and bots

**Game rules** holds friendly fire, the tactical shield, the bomb countdown, team balance, all talk, flashlight, footsteps, kicking team killers and idle players (the game's one switch for both) and what dead players may watch (by default their own team, through its players' eyes), plus round time (1–9 minutes), freeze time (0–15 seconds), buy time (15 seconds to 5 minutes) and start money ($800–$16,000). New servers use Counter-Strike 1.6's defaults, except for rounds of 2 minutes 30 seconds, 3 seconds of freeze time, 30 seconds to buy, no shield, the bomb countdown, and dead players kept to their own team in first person. The rules go into `server.cfg`, so every map keeps them. Saving while the server runs sends only the changed settings to its console, and nothing restarts. Each row's tag says when a change takes effect: **now**, **next round**, or for start money **new players**, since players already in a team keep their own money.

The shield rule needs AMX Mod X, because Frag16 Server's own `frag16_rules` plugin blocks the purchase. So does the bomb countdown: the game hides the round timer once the bomb is planted, and the plugin brings it back a second later, counting down the bomb's fuse (`mp_c4timer`), for every client. Zombie Plague sets flashlight and buy time itself, so those rows are locked while it is on.

**Bots** runs [YaPB](https://github.com/yapb/yapb), which FWGS ships beside the CS server module. Bots fill the server: with **Fill to 6** and 3 people online, 3 bots play, and one leaves each time a person joins. One slot always stays free for the next person. An empty server has no bots: they come with the first person and leave with the last, unless **Play on an empty server** is on. Skill runs from Newbie to Godlike. **Bots' team** applies to bots that join after the change. The other settings apply at once. The dock counts people and bots apart (`3 + 3 bots / 22`).

Engines installed before Frag16 Server had bots lack YaPB. Choose **Download YaPB** under **Bots**: it downloads the CS server module again, checks its digest and adds only YaPB. Where AMX Mod X runs, YaPB loads as a Metamod plugin. Elsewhere it loads in front of the game library. The map pack brings a navigation graph for most of its maps, which the app copies into YaPB's graph folder at each start; a graph YaPB or you changed since stays. For a map without one, YaPB downloads a graph from its graph database on GitHub, checking TLS against the root certificates that ship with Frag16 Server. Nothing is uploaded. Frag16 Server writes YaPB's settings and its own list of bot names to `engine-v1/cstrike/addons/yapb/conf/` on each start.

## AMX Mod X

Frag16 Server builds AMX Mod X for Apple Silicon, Linux x64 and Windows x64. Open **Plugins** while stopped. There, the core, **Ultimate Sounds**, **StatsX**, **Vote kick**, **Grenade drops** and **Admins** are required on every launch. The app upgrades older profiles automatically and preserves optional selections. Each switch saves immediately for that server. Restart hosting to apply changes.

| Plugin | Default | What it does |
| --- | --- | --- |
| [Ultimate Sounds 1.7](https://forums.alliedmods.net/showthread.php?t=66006) | Locked on | Announces round starts, streaks and last-player events. The pack includes 12 supplied recordings and three additional [server sound files](https://gamekill.cz/cstrike/sound/misc/). |
| StatsX | Locked on | Displays round totals, team scores, best score and most damage in the game. Logs round totals in the host console. |
| Vote kick | Locked on | Lets a dead player with 5 kills ask their team to vote a teammate off. Frag16 Server's own, modelled on [LAN Vote Kick](https://github.com/andygruber/retro-lan). |
| Grenade drops | Locked on | G drops the grenade in hand for someone else to pick up, and the dead drop all of theirs. Frag16 Server's own. |
| Admins | Locked on | Owners, admins and moderators who kick, ban, slap, move players, change the map, start map votes and add bots. Frag16 Server's own. |
| [Zombie Plague 5.0.8](https://forums.alliedmods.net/showthread.php?p=636755) | Off | Game mode. Zombies infect humans in up to seven kinds of round, with zombie classes, ammo packs and extra items. Requires two or more live players. |
| [Warcraft 3 Frozen Throne](https://github.com/wc3mods/war3ft) | Off | Game mode. Players pick one of eight races, earn XP for kills and objectives, and unlock skills, an ultimate and shop items. Type `/war3menu` in chat. |
| CSDM | Off | Game mode. Deathmatch with no rounds: players come back a second after dying, briefly protected, with free guns of their choice. Free for all, or teams. Frag16 Server's own. |
| GunGame | Off | Game mode. Players climb a ladder of 23 weapons, two kills a gun unless the host chooses one or three; a knife kill steals a level, and one on the last level wins. Free for all, or teams. Frag16 Server's own. |
| Welcome message | Off | Greets human players in chat when they join. |
| High ping kicker | Off | Warns a player in chat while their ping is above the limit (200 ms unless the host chooses 150 or 300), and kicks them if it stays there for 30 seconds. Frag16 Server's own, after [High Ping Kicker + ColorChat](https://amxx.pl/topic/46067-high-ping-kicker-colorchat/). |

**StatsX** supports `/me`, `/score`, `/hp`, `/statsme`, `/rank`, `/rankstats` and `/top15` in player chat. A player's `/switch` preference affects only their own HUD. The server continues collecting stats. CSX stores rankings per server in `engine-v1/cstrike/addons/amxmodx/data/csstats.dat`. Names are the ranking key, so using the same name shares a record and changing names starts a different one. Bots stay out of the ranking, but their hits and kills count: a round against bots has its best score and most damage, and a player's kills on bots count toward their own stats.

**Vote kick** starts from the web HUD's button (or K) while dead, from `votekick` in the console, or from `/votekick` in chat. The starter needs 5 kills on the scoreboard and may start one vote every 5 minutes; one vote runs at a time. They pick a human teammate who isn't an admin (`ADMIN_IMMUNITY`). The team's other humans get 30 seconds to press 1 (yes) or 2 (no), with the starter counting as yes. It passes with 60% of the voters and at least 2 yes, so a team needs 3 humans. The player is kicked and kept out for 5 minutes. Players are recognised by their web client's secret, else their Xash3D ID, else their name, never their address, since web players arrive through the host's bridge, many from one address. Waits and kicks last through a map change, in `engine-v1/cstrike/addons/amxmodx/data/votekick.ini`.

**Grenade drops** lets G (the game's `drop`) throw the grenade in hand on the floor like a gun, one at a time: with two flashbangs, one drops and the other stays in hand. A grenade with its pin pulled can't be dropped. The dead drop every grenade they carried, through ReGameDLL's own `mp_nadedrops 2`, which the plugin turns on. Anyone who can carry it picks it up by walking over it.

**Admins** come in three roles. A moderator slaps, slays, moves players between teams, kicks, bans for up to a day and starts a map vote. An admin also changes the map, restarts the round, adds and removes bots, bans for longer and makes moderators. The owner also makes admins and takes roles away. No one can act on another admin in game, and only the host makes owners. Every action is announced in chat. Players with a role are never kicked for idling, so they can spectate as long as they like. With no Steam accounts, the web client gives each player a secret of its own for each server, which the server keeps only as a SHA-256 hash; desktop clients sign in by name and password (`setinfo _pw`), and the name is then reserved. Admins, invite codes and bans are kept in `engine-v1/cstrike/addons/amxmodx/data/frag16_admins.ini`.

To make yourself the owner, open **Settings › Admins**, choose Owner and **Create invite code**, then type `/admin` and the code in the game's chat within 10 minutes; no one else sees it. The same page lists the admins, cancels invite codes, adds desktop players by name and password, and lifts bans. On the **Players** tab, each player's ⋯ menu gives them a role, moves them to a team, kicks or bans them. Changes apply at once: while the server runs Frag16 Server sends them to the admin plugin, and while it's stopped it edits the file itself.

**High ping kicker** reads each human player's ping every 10 seconds. Above its **Ping limit**, it warns them in chat with the seconds left. Four checks in a row above the limit kick them, and one within it starts the count again, so a player is kicked 30 seconds after their first warning, and everyone sees why in chat. Admins and moderators (`ADMIN_IMMUNITY`), bots and HLTV are never checked, nor is anyone in their first 30 seconds after joining or a map change, while pings jump as the map loads. To change the limits on a running server, set `frag16_maxping` (50 to 1000 ms), `frag16_ping_checks` (1 to 20) and `frag16_ping_interval` (5 to 60 seconds) in the console. Packet loss has no limit until you set `frag16_maxloss` (1 to 100 percent; 0 turns it off again). Then a check also counts against a player losing more than that, and their warning and kick say it was the loss. The settings go back to the chosen limit and the defaults when the server starts again.

**Game modes.** Zombie Plague, War3FT, CSDM and GunGame each change the whole game, so only one can run on a server. Turning one on in **Plugins** turns the others off. War3FT also loads the AMX Mod X `engine` and `fun` modules.

**Plugin settings.** A plugin with settings has a cog at the end of its row in **Plugins**, which opens its settings in the list's place, and the row sums them up. Each choice is a card; War3FT's XP cards draw the climb, levels against kills, from War3FT's own XP tables (`src/main/war3.ts`), at the XP rate and start level chosen. Like the switches, a choice saves at once and changes only while the server is stopped; it applies at the next start, and stays while the plugin is off. Frag16 Server writes the choices' settings to `amxx.cfg`, which AMX Mod X runs on every map once its plugins have registered theirs.

| Plugin | Setting | Choices (default first) |
| --- | --- | --- |
| Zombie Plague | Modes | **All seven** (mostly infection, and now and then multiple infection, swarm, nemesis, survivor, plague or armageddon), **Infection only** |
| Warcraft 3 Frozen Throne | XP | **Quick** (`wc3_save_xp 0`), **Saved** (`wc3_save_xp 1`) |
| | XP rate | **Normal** (`wc3_xp_multiplier 1.0`), **Double** (`0.5`) |
| | Start level | **0**, **3**, **5** (`wc3_start_level`) |
| CSDM, GunGame | Mode | **Free for all** (`mp_freeforall 1`), **Teams** (`0`) |
| GunGame | Kills per level | **2**, **1**, **3** (`frag16_gg_kills`) |
| High ping kicker | Ping limit | **200 ms**, **150 ms**, **300 ms** (`frag16_maxping`) |

War3FT's **XP**: **Quick** is War3FT as it ran before: level 10 comes in about 120 kills, and a player's XP lasts until they leave or the map changes. **Saved** takes about 2,200 kills and keeps each race's XP and skills between maps, restarts and visits, saved at every round end, when a player leaves and when the map ends. Frag16 Server then loads the `sqlite` module, and War3FT keeps the XP in `engine-v1/cstrike/addons/amxmodx/data/sqlite3/war3ft.sq3`, under the same browser key the admin plugin knows web players by, else a Xash3D ID, else the name. A player away for more than 31 days loses theirs. Going back to Quick leaves the file alone. **XP rate** Double halves the XP each level needs, as War3FT's multiplier does, rounded: level 10 in about 60 kills with quick XP. **Start level** gives a race that level's XP while the player has none for it, so they start with that many skill points to spend; with saved XP, a race a player already has XP for keeps it. War3FT runs its own `war3FT.cfg` after `amxx.cfg`, so Frag16 Server writes these three into it as well.

Zombie Plague's rounds are its game mode plugins. Each round it tries the other six in turn, each with a 1 in 20 chance (`zp_<mode>_chance` in `zombieplague.cfg`), and runs infection when none comes up. **Infection only** leaves the other six out of its plugin list, `plugins-zombie_plague.ini`, so every round starts with one zombie.

CSDM and GunGame use ReGameDLL's own deathmatch settings (`mp_round_infinite`, `mp_forcerespawn`, `mp_respawn_immunitytime`), which their plugins set on every map, and turn off the bomb, buying and the map's own weapons. In free for all (ReGameDLL's `mp_freeforall`) everyone is an enemy, but ReGameDLL still brings each player back at their own team's spawns, beside the enemies who came back there. Its random spawns (`mp_randomspawn`) need navigation files the maps don't have, so the plugins move each player who spawns to a spawn of either team with no one alive within 400 units, picked at random, or else to the one furthest from everyone (`native/plugins/frag16_spawns.inc`). In **CSDM**, players come back a second after dying with a knife, a pistol, a grenade, two flashbangs, full armour and the primary weapon they chose, protected for two seconds or until they fire. Web players pick their guns on the HUD; on the regular game a menu asks at spawn, and `/guns` in chat opens it again. Bots take random guns. In **GunGame**, every player starts on the Glock and moves up the ladder (pistols, shotguns, SMGs, rifles, the M249, an HE grenade, the knife) with two kills a gun, or the one or three its **Kills per level** chooses, and one each for the grenade and the knife. A knife kill takes a level from the victim and gives one to the killer; a knife kill on the last level wins, and eight seconds later a new race starts on the same map. Nothing can be bought, picked up or dropped. Web players see their level on the HUD; the regular game shows it as a line of text.

**Zombie Plague** is the full ZP 5.0.8: zombie and human classes, ammo packs, extra items, and its seven game modes. In an infection round one random player starts as a zombie, and zombies turn the humans they hit into zombies. The last human takes normal damage to allow a round to finish. M opens its menu. See [native plugin notes](native/README.md) for source credits, audio details and build limitations.

**Loaded** means the native core reported startup. Use **List in console** or `amxx plugins` to see which scripts actually ran. The console also accepts `amxx version`, `amxx modules` and `meta list` when enabled. The app keeps one server per Electron user-data directory. Each directory owns its own `server.json` selections and `engine-v1/cstrike/addons/` tree. It can share the read-only game folder with another profile. Use distinct UDP ports for simultaneous processes. There is no in-app multi-server selector yet.

The experimental build combines [FWGS Metamod-P](https://github.com/FWGS/metamod-p) and the [AMX Mod X 1.10 core](https://github.com/alliedmodders/amxmodx) with a 64-bit Pawn interpreter. It only loads selections from the bundled catalog in a managed installation. Keep the engine and game directories trusted. Frag16 Server regenerates its config files on startup and leaves plugin data and logs in the server folder. Move any existing unmanaged `addons` folder aside before starting the server.

Precompiled 32-bit scripts need recompiling from trusted `.sma` source. The build omits the standard admin pack, third-party native modules, dynamic natives, JIT, Valve filesystem API and engine-specific hooks such as cvar binding and the newer disconnect forwards. Plugins requiring these APIs need additional porting. No Steam client or login is required.

### Adding a bundled plugin

1. Place reviewed, core-only Pawn source in `native/plugins/` alongside the examples. Use a short lowercase filename such as `example.sma`.
2. Add the matching ID (`example`), display name and description to `catalog` in `src/main/amxx.ts`. Selection is per profile. No renderer-supplied paths or native libraries are accepted.
3. With Python 3.9+ and Git, on an Apple Silicon Mac with the Xcode command line tools, on Linux x64 with clang and the zlib headers, or on Windows x64 with LLVM's clang and Visual Studio's C++ build tools, run `npm run build:amxx`, then `npm start`. Enable the new entry under **Plugins** and verify it after a map change. Rebuild the desktop package to update an installed copy.

`native/build.py` fetches pinned Git revisions for AMX Mod X, AMTL, Metamod-P and the HL SDK into an ignored cache. It patches fresh source exports, compiles the libraries and Pawn compiler, then packages 8-byte-cell plugin images. Packaging runs this step automatically on each. The bundle includes upstream license notices, modified Metamod and AMX sources, build patches and plugin source under the app's resources, in `amxx-darwin-arm64/`, `amxx-linux-x64/` or `amxx-win32-x64/`. Other platforms keep the direct server launch.

## Docker

The Docker image runs the same server, with AMX Mod X and YaPB, up to 8 of them in one container, and serves Frag16 Server's controls as a web page on port 8080. Its first page lists the servers ([design/multi-server.html](../../design/multi-server.html), option A): each one's status, mode, map, players and port, with Start or Stop, Play and Open, and a menu to edit its name, mode, port and players, duplicate it or delete it. Its dock holds what they share: the game data, with its download, and the ports Docker has to publish for them. Open goes to a server's own page at `/servers/<number>/`, with the same tabs as the app and a phone layout, and **All servers** back to the list. Each server also has its play page at `/servers/<number>/play/` (built from `apps/play`, with our renders of the stock and map pack maps for its loading screen), which joins that server from the browser: **Play** on its row or in its page's header opens it while the server is online. Its game reaches the server through a WebSocket at `/servers/<number>/play/socket` that only the page's own origin may open, bridged to the server's UDP port on the container's loopback. Old links to `/play/` go to the first server's play page. CI publishes it to `ghcr.io/tautvydasderzinskas/frag16-server` with each Frag16 Server release, the same version as the desktop apps on that release (see [Releases](../../docs/DEVELOPMENT.md#releases)), tagged with that version (`1.2.3`), its minor and major lines (`1.2`, and `1` from 1.0 on) and `latest`, which is always the newest release. Commits that make no release publish no image. It runs on Linux x64 hosts.

```sh
docker run -d --name frag16-server --restart unless-stopped \
  -p 8080:8080 -p 27015-27022:27015-27022/udp -p 27023:27023/udp -p 27023:27023/tcp -v frag16-server:/data \
  ghcr.io/tautvydasderzinskas/frag16-server
```

Open `http://<host>:8080/`. On the first run the page offers to download the game data: SteamCMD, in the image, fetches dedicated server app 90 anonymously into the volume, retrying up to five times. To use game data you already have, mount a folder holding `valve/` and `cstrike/` at `/data/game` instead. The engine reads it through its read-only search path, so it must be a trusted installation.

**Install the control panel as an app.** Open the server list or a server's controls over HTTPS, or use `http://localhost:8080/` on the host. Choose **Install app** in a supported browser or **Share → Add to Home Screen** on iPhone or iPad. For a phone on your network, use a trusted HTTPS reverse proxy. The installed app opens the server list in its own window and needs a connection to the running container.

The `/data` volume keeps the game data, which every server reads, the list of servers (`servers.json`, which also notes the ones running) and each server's settings and engine folder: the first server's where a single server always kept them (`server.json`, `engine-v1/`), so a volume from before keeps its server, and each added one's under `servers/<number>/`. The engine comes from the image and is copied into each server's folder when an image update brings a different one; files Frag16 Server added there stay. The servers share one game data download and one version check (`updates.json`). `docker stop` stops every game server cleanly before the container exits, and the servers that were running start again when the container, or a new one on the same volume, starts. A server stopped from the page, or one that failed, stays off.

Each server is listed on frag16.com and Xash3D's master servers unless you set `FRAG16_LISTED=0`; frag16.com lists up to 8 from one address. All games share TCP and UDP 27023 for the services described above. Each server needs a port of its own, which the page checks as it is typed: no other server's, not the page's own, and from 1024 to 65535. Docker passes on only the ports published when the container started, so the examples publish 27015 to 27022, one for each of 8 servers, under the same numbers on both sides of `-p`. A server on another port needs that one published as well; the list's **Ports to publish** gives the compose lines for every server there.

**The control page starts unlocked.** Anyone who reaches it can manage every server. On the list, choose **Admin lock → Set password** and get the setup code with `docker exec frag16-server cat /data/admin-setup-code`. The [admin lock](../../docs/control-page-private.md) protects the controls, API and live events with a password and a two-symbol check. Direct play links remain public. Publish it only to a network you trust, or bind it to the host (`-p 127.0.0.1:8080:8080`) and reach it through an SSH tunnel. Behind a reverse proxy, pass WebSocket upgrades through for `/servers/<number>/play/socket`. The event streams at `/api/events` and `/servers/<number>/api/events` send `X-Accel-Buffering: no`, so nginx passes live updates on without buffering them.

| Variable | Default | What |
|---|---|---|
| `FRAG16_LISTED` | listed | `0` keeps every server off frag16.com's list and the master servers |
| `FRAG16_REGISTRY` | `https://frag16.com/api/servers` | The server list a listed server registers with; `0` keeps it off frag16.com's list only. The desktop app reads it too |
| `FRAG16_ADDRESS` | unset | The address players reach the host at (an IP address or a name), where their games download a map's files from the shared TCP port. Unset, a listed server uses the address frag16.com saw, and an unlisted one leaves downloads to the engine, as the container's own address isn't one players reach |
| `FRAG16_VERSION` | the image's release | The version frag16.com's list shows, and the one the version check compares |
| `FRAG16_GAME_DATA` | unset | `steam` downloads missing game data at start, for hosts that never open the page |
| `FRAG16_SERVICES_PORT` | `27023` | WebTransport on UDP, status and native downloads on TCP |
| `FRAG16_WEB_PORT` | `8080` | The page's TCP port inside the container |
| `FRAG16_MAP_PACK` | `/opt/frag16-server/map-pack` | The bundled map pack used before a refresh |

To build the image yourself, run `docker build --platform linux/amd64 -f apps/server/Dockerfile -t frag16-server .` from the repository root. It builds AMX Mod X as CI does, downloads the engine from FWGS's releases and the map pack from the release `src/main/pack-archive.ts` pins (checked by its SHA-256), and builds the play page in the root workspace (`npm run build -w @frag16/play`), which fetches the Counter-Strike client build from jsDelivr and checks it against its pins; Valve's game data is never in the image. CI builds it on every run, passing in the engine and map pack it keeps cached and the AMX Mod X its `amxx` job built (`--build-context engine=… --build-context maps=… --build-context amxx=…`), so its image build downloads nothing from GitHub, and checks it with `tests/docker-smoke.ts`: the first-run download offer, a second server added beside the first and none on a port taken, then a server started from the page's API that answers queries with AMX Mod X loaded, a play page that lists the map's files, serves the map pictures and reaches the server through its bridge, a change to a map of the pack, a server that stops on `docker stop`, and a new container on the same volume that starts it again. Run it locally with `node tests/docker-smoke.ts <image> <folder holding valve and cstrike>`. If FWGS is still publishing the platform archives, CI can reuse the most recent cached engine for the same OS and installer. It checks the restored files against their SHA-256 installation stamp and fails if the cache is missing or incomplete. For development without Docker, `node scripts/install-engine.ts <folder>` installs a stamped engine, and `FRAG16_DATA=<data folder> FRAG16_ENGINE=<that folder> npm run start:web` serves the page; build the play page with `npm run build -w @frag16/play -- apps/server/dist-web/play` from the repository root to serve it too.

If GitHub creates the package as private on its first publish, its owner makes it public once, in the package's settings under **Change visibility**.

## Development

Use Node.js 24 or newer and npm. The app has no production npm dependencies.

```sh
npm ci
# On Apple Silicon, Linux x64 or Windows x64, build the required plugins before the first development launch.
npm run build:amxx
npm start            # builds dist/ and opens the app
npm run typecheck
npm test
npm run test:desktop
npm run maps         # fetches the map pack into build/map-pack; npm run dist does too
npm run dist
```

The app is TypeScript and SCSS. `npm run build` (`scripts/build.ts`) bundles it into `dist/` with esbuild and Dart Sass; `dist/` is build output and isn't committed.

| Folder | What |
|---|---|
| `src/main/` | Main process: settings, launch plan, engine install, server process, UDP queries, tray, the frag16.com listing (`registry.ts`). `controller.ts` holds what the window asks for, shared by Electron and the web server; `fleet.ts` runs a controller for each of the Docker image's servers, with the game data (`game-data.ts`) and version check they share |
| `src/preload/` | Sandboxed preload exposing the typed `window.frag16` API |
| `src/renderer/` | The window (layout A, "launcher tabs"): one module per tab, pure view logic in `view.ts` and `format.ts`. `list/` is the Docker page's list of servers (`list.html`, which takes the icons and the updates drawer from `index.html` as it is built). `festive.ts` is built on its own to `festive.js`, which runs right after the title bar so on a festive day its mark is dressed before the first paint |
| `src/renderer/styles/` | SCSS on the shared Retro Panel theme (`packages/theme`), loaded in cascade layers |
| `src/web/` | The Docker image's web server: the list's calls as `POST /api/<channel>`, each server's as `POST /servers/<number>/api/<channel>`, their events over server-sent events, and each server's play page (`play.ts` loads `apps/play`'s server side and says what it may use) |
| `src/shared/` | Types shared by all of them |

The desktop test runs Electron with a temporary profile. After `npm run build:amxx`, set `AMXX=1` to include plugin controls and persistence. In live mode this also tests switching off a single plugin, then disabling Infection and verifying Ultimate Sounds, StatsX, Vote kick, Grenade drops and Admins remain running. Set `ENGINE` to an existing trusted engine directory to copy it for the test and skip downloading. Set `LIVE=1` to install the runtime into that profile and exercise a real server with local `server-data/` on UDP 27057. Set `ROTATE=1` as well to test a one-minute transition with the macOS dashboard minimized. The default tests use synthetic player replies and require loopback socket access.

Run `npm run icons` after editing `src/assets/mark.svg` or `build/tray.svg`. Packaging regenerates the PNGs automatically.

On festive days the title bar's mark and the Docker page's tab icon dress up for the day, in the desktop window and on the Docker page alike (`design/festive-logo.html`, option B). Pointing at the mark or tabbing to it opens a card that names the day; on a phone, press and hold it. The days, the drawings and the card live in `packages/theme/src/festive` and `packages/theme/scss/_festive.scss`, shared with frag16.com; the day is the computer's own, checked again after each midnight. The app icon, Dock and tray stay plain.

The main process owns configuration, downloads, process control and UDP queries. A sandboxed renderer calls a small preload API. Settings are persisted in `server.json` in Electron's user-data directory, alongside `engine-v1/`. The writable engine directory contains an app-managed `cstrike/server.cfg` regenerated on start. On macOS these paths are under `~/Library/Application Support/Frag16 Self-hosted Server/`; on first start the app moves `engine-v1/` and `server.json` over from an older `Outpost` folder.

Docker control page play goes through the play page (`apps/play`) and its WebSocket bridge to the server's UDP port. Keep desktop management IPC local and separate from game traffic.
