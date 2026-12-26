# Features

Everything Frag16 does, in more detail. The [README](../README.md#features) picks out the highlights; frag16.com's
[docs](https://frag16.com/docs/) cover hosting and playing step by step.

- [A real Counter-Strike 1.6 server](#a-real-counter-strike-16-server)
- [The control page](#the-control-page)
- [Several servers in one container](#several-servers-in-one-container)
- [Game modes](#game-modes)
- [Plugins](#plugins)
- [Bots and game rules](#bots-and-game-rules)
- [Maps](#maps)
- [Admins without Steam](#admins-without-steam)
- [Play in the browser](#play-in-the-browser)
- [Frag16's game client](#frag16s-game-client)
- [Frag16's HUD](#frag16s-hud)
- [Private, local or listed](#private-local-or-listed)
- [Updates](#updates)
- [Free, no account, and offline](#free-no-account-and-offline)

## A real Counter-Strike 1.6 server

- [Xash3D FWGS](https://github.com/FWGS/xash3d-fwgs), an open engine for Half-Life games, with ReGameDLL, Metamod-P
  and AMX Mod X 1.10, built for Linux x64, Windows x64 and Apple Silicon.
- **In Docker** on a home server or a small VPS ([Host with Docker](../README.md#host-with-docker)), or as a
  **desktop app** on Windows, macOS and Linux ([Frag16 Server app](server-app.md)).
- **Game data from Steam without an account**: the Docker image downloads Valve's files anonymously (about 800 MB),
  or uses a Half-Life folder you already have. Frag16 ships none of Valve's files.
- Tested in CI on Linux and Windows with a real server, bots and AMX Mod X's in-server checks.

## The control page

One page for everything, in Docker (a web page on port 8080) and in the desktop app (its window):

- **The server**, over its game mode's picture: start and stop; the map, changed live for everyone; players, uptime
  and the next map; and **Change mode**, from pictures of the modes.
- **Players**: who's on, their score and role; give a role, move to a team, kick or ban from each player's menu.
- **Console**: the live console, with any server command.
- **Maps**: the map rotation, in order, with minutes for each map, and an **Auto-rotate** switch.
- **Rules** and **Bots**: each change says when it applies.
- **Plugins**: a switch for each plugin and game mode, and a cog for the ones with settings.
- **Admins** and **General**: who runs the server; its name, starting map, players and network.
- **Play**: the game in a browser tab, after choosing a name, spray, crosshair and graphics.

It fits a phone as well as a desktop. Under **Appearance** you choose the mode's picture, plain dark or plain light, and
how see-through the panels are.

## Several servers in one container

- Up to **8 servers** in one container, say a Classic, a War3FT and a Zombie Plague one, side by side in the page's
  dock. Click one, or use the arrow keys, to see and manage it.
- **Add a server** picks its mode, name, port and players, and starts its rules, bots and maps from the mode's
  defaults or copies them from a server you have.
- The page checks each port as you type and offers the next free one; **Network**, in the container's settings,
  gives the compose lines for every server you have.
- The servers share the game data and the version check, and keep their own settings, maps, plugins, admins and
  console.
- Servers that were running when the container stopped start again with it.

## Game modes

One switch each, and one at a time: turning one on turns the others off. A listed server's mode shows on
[frag16.com's list](https://frag16.com/servers/), which can show one mode at a time.

- **Zombie Plague 5.0.8**: zombies turn the humans they hit into zombies, with zombie and human classes, ammo packs and
  extra items (<kbd>M</kbd>). **All seven** modes (mostly infection, now and then multiple infection, swarm, nemesis,
  survivor, plague or armageddon), or **Infection only**.
- **Warcraft 3 Frozen Throne**: eight races, XP for kills and objectives, skills, an ultimate and a shop
  (`/war3menu`), with the ultimate on the middle mouse button, the race's action on H, its shops in the buy
  screen (B, then 9 or 0) or on `-` and `=`, and a race picker of portraits. **Quick** XP (level 10 in about 120 kills, kept until you leave) or **Saved** XP (kept between maps
  and visits for 31 days), a **Double** XP rate, and a start level of 0, 3 or 5.
- **CSDM**: deathmatch with no rounds and no bomb; back a second after dying, briefly protected, with the guns you
  chose. Press **B** in Frag16 or use `/guns` in the regular game to change weapons. Free for all or teams.
- **GunGame**: climb a ladder of 23 weapons, 1, 2 or 3 kills a gun; a knife kill steals a level, and one on the last
  level wins. Free for all or teams.

Zombie Plague's `zm_` maps and GunGame's `gg_` maps show only on a server running that mode, and a new server of the
mode starts on them.

## Plugins

| Plugin | Default | What it does |
| --- | --- | --- |
| Ultimate Sounds | On | Announces round starts, kill streaks and last-player moments |
| StatsX | On | Round totals, team scores, best score and most damage; `/rank`, `/top15`, `/me` and more |
| Vote kick | On | A dead player with 5 kills asks their team to vote a teammate off for 5 minutes |
| Grenade drops | On except in CSDM | <kbd>G</kbd> drops the grenade in hand for someone else; the dead drop all of theirs |
| Admins | On | Owners, admins and moderators with a menu in the game ([below](#admins-without-steam)) |
| Welcome message | Off | Greets people in chat when they join |
| High ping kicker | Off | Warns players above a ping limit (150, 200 or 300 ms), and kicks them after 30 seconds |

Each switch saves at once and applies at the next start. The plugin list is in
[frag16.com's docs](https://frag16.com/docs/plugins/), and how they're built in
[apps/server/README.md](../apps/server/README.md#amx-mod-x).

## Bots and game rules

- **Bots that make room**: [YaPB](https://github.com/yapb/yapb) bots fill the server to the number you choose and
  leave one at a time as people join, always keeping a slot free. An empty server has none unless **Play on an empty
  server** is on.
- **Skill** from Newbie to Godlike, and the **team** bots join. The control page counts people and bots apart
  (`3 + 3 bots / 22`).
- Frag16's map pack brings a navigation graph for most of its maps; YaPB downloads one for others.
- **Game rules without config files**: friendly fire, the tactical shield, the bomb countdown, team balance, all talk,
  flashlight, footsteps, kicking team killers and idle players, and what dead players may watch; round time (1–9
  minutes), freeze time (0–15 seconds), buy time (15 seconds to 5 minutes) and start money ($800–$16,000).
- Saving on a running server changes only what you changed, and nothing restarts. Each rule says when it takes
  effect: **now**, **next round** or **new players**.

## Maps

- The 25 stock maps, plus **Frag16's map pack**
  ([frag16-maps](https://github.com/TautvydasDerzinskas/frag16-maps)): community maps such as `de_mirage`, `de_alps`
  and `cs_rio`, and the game modes' own.
- **Map rotation**: add, remove and reorder maps, with 1 to 180 minutes each.
- **Fast map downloads**: a player missing a map gets it over HTTP from the server's game port in seconds, instead of
  the engine's own transfer at about 35 KB/s.
- Our own pictures of every stock and map pack map, on frag16.com's list and the loading screen.

## Admins without Steam

- Three roles: **moderators** slap, slay, move, kick, ban for up to a day and start map votes; **admins** also change
  the map, restart the round, add bots and make moderators; **owners** also make admins.
- **Become the owner** under **Admins**: create an invite code, then type `/admin` and the code in the game's
  chat.
- In the game, <kbd>~</kbd> or <kbd>F2</kbd> opens the admin menu, and a hint shows admins the keys while they are dead
  or spectating. Every action is announced in chat, and no one can act on another
  admin.
- No Steam accounts: browser players are known by a secret of their own for each server, kept only as a hash; desktop
  players sign in by name and password.

## Play in the browser

- **Play** on the control page opens the game in a browser tab and joins the server, with nothing to install.
- On [frag16.com's list](https://frag16.com/servers/), **Play › Play on web** connects directly to hosts
  with web play ready. Each listed host sets up WebTransport and rotates its own certificate automatically.
- The first join downloads the game's files (100 to 150 MB); the browser keeps them for next time.
- A profile for each player on the computer: name, avatar, spray, crosshair, mouse and graphics presets
  (Recommended, Performance, Best graphics or your own).
- On frag16.com, the Esc menu's **Copy invite link** gives a link that joins the same server.

## Frag16's game client

A desktop app for Windows, macOS and Linux that plays every server on frag16.com ([guide](client-app.md)):

- **Game files from Steam**: Half-Life in your Steam library, or a download with no Steam account (about 600 MB), then
  Frag16's map pack.
- **Who's playing?**: a profile for each player on the computer, with their name, avatar, spray, crosshair, controls,
  graphics and admin password.
- **Servers**: frag16.com's list with each server's ping and players, a search, a filter by game mode, and pins that
  keep a server at the top.
- **frag16:// links**: **Play › Play on downloaded client** on frag16.com opens the server in the client.
- Each server's own sounds, models and maps are fetched before the join, so the game loads everything from your
  computer.

## Frag16's HUD

Every way of playing (the browser, the control page's Play and the game client) shows Frag16's own screens over the
game, on any server:

- A broadcast-style HUD: health, armour, money, the round clock and the score.
- A **radar** that turns with you, over a picture of the map from above, with the bomb, its carrier and your
  teammates.
- The **bomb**: planting and defusing as its keypad, and a sticker when it's too late.
- The **scoreboard**, team and skin picker, **buy screen** and plugin menus.
- The kill feed, radio, kill streaks, round results and chat.
- Each game mode's own: Zombie Plague's infection meter, ammo packs and night vision; Warcraft 3's race emblem filling
  with XP, its level, items and ultimate; GunGame's level card; CSDM's gun bar at each spawn.
- An **Esc menu** under glass, the match going on behind it: Resume, Full screen and Leave server.
- Waiting for a seat on a full server, and our own loading screen with the map's picture.

## Private, local or listed

- **This computer only**, **your network** (LAN), or **the internet**: the desktop app has a switch for it; Docker
  publishes the ports you choose.
- A server that players can reach from the internet is listed on [frag16.com](https://frag16.com/servers/) and in
  Xash3D's own internet server list. frag16.com checks it over TCP before listing it, again every 3 minutes, and drops
  it when it stops.
- The control page says whether it's listed, or what to fix (the port to forward, another program on it).
- `FRAG16_LISTED=0` keeps a Docker server off both lists, and `FRAG16_REGISTRY=0` off frag16.com's only.
- No limits by address: browser players share the host’s local bridge, so many can play from one address.

## Updates

- Frag16 Server and Frag16's game client check GitHub for a new release at start and every 6 hours.
- The bell (in the server) or the version (in the client) opens **Updates**: whether a newer release is out, how to
  install it, and what each release brought.
- Nothing updates itself. Docker updates with `docker compose pull && docker compose up -d`; the desktop apps offer
  their system's installer. Settings, admins and game files stay.

## Free, no account, and offline

- Free to host and to play, with no account anywhere: not on frag16.com, not in the apps, not with Steam.
- Everything a server needs is in its container or the app: it keeps running on a LAN or offline.
- frag16.com's list shows each server's name, map, players and address, and nothing about the players on it.
