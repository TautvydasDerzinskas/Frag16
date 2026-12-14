---
title: Plugins and game modes
description: The AMX Mod X plugins that come with the server, and its Zombie Plague, Warcraft 3, CSDM and GunGame game modes.
order: 3
---

Frag16 Self-hosted Server comes with AMX Mod X, built for Apple Silicon, Linux x64 and Windows x64. Open **Plugins**
while the server is stopped. Each switch saves at once; start the server again to apply it. A plugin with settings has a
cog at the end of its row, which opens them; they save and apply the same way.

| Plugin | Default | What it does |
| --- | --- | --- |
| Ultimate Sounds | On | Announces round starts, kill streaks and last-player moments. |
| StatsX | On | Round totals, team scores, best score and most damage. Players type `/rank`, `/top15`, `/me` and more. |
| Vote kick | On | A dead player with 5 kills can ask their team to vote a teammate off. |
| Grenade drops | On | <kbd>G</kbd> drops the grenade in hand for someone else; the dead drop all of theirs. |
| Admins | On | Owners, admins and moderators with an in-game menu. See [Admins](/docs/admins/). |
| Zombie Plague | Off | Game mode: zombies infect humans in up to seven kinds of round. Needs two or more live players. |
| Warcraft 3 Frozen Throne | Off | Game mode: eight races, XP, skills, ultimates and a shop. Type `/war3menu` in chat. |
| CSDM | Off | Game mode: deathmatch with no rounds and free guns of your choice. Type `/guns` in chat. |
| GunGame | Off | Game mode: climb a ladder of 23 weapons; a knife kill on the last level wins. |
| Welcome message | Off | Greets people in chat when they join. |
| Server info | Off | Answers `/server` in chat with the map and player count. |
| High ping kicker | Off | Warns players whose ping is above the limit, and kicks them if it stays there for 30 seconds. |

## Game modes

Zombie Plague, Warcraft 3, CSDM and GunGame each change the whole game, so only one runs at a time: turning one on
turns the others off.

- **Zombie Plague 5.0.8.** Zombies turn the humans they hit into zombies; the last human takes normal damage so the
  round can end. It has zombie and human classes, ammo packs and extra items; press <kbd>M</kbd> for its menu. Its cog
  chooses the **Modes**: **All seven**, the default, is mostly infection rounds, where one random player starts as a
  zombie, and now and then multiple infection, swarm, nemesis, survivor, plague or armageddon. **Infection only** makes
  every round an infection round.
- **Warcraft 3 Frozen Throne.** Players pick one of eight races, earn XP for kills and objectives, and unlock skills, an
  ultimate and shop items. Its cog has three settings, and the **XP** cards draw each choice's climb of levels against
  kills at the rate and start level chosen.
  - **XP.** **Quick**, the default, reaches level 10 in about 120 kills, and a player's XP lasts until they leave or
    the map changes. **Saved** takes about 2,200 kills and keeps each race's XP between maps, restarts and visits, for
    players who come back within 31 days. Browser players are known by their browser, so use the same one to keep your
    levels.
  - **XP rate.** **Normal**, the default, or **Double**, which halves the XP each level needs: level 10 in about 60
    kills with quick XP.
  - **Start level.** **0**, the default, **3** or **5**: each race starts at that level, with that many skill points to
    spend. With saved XP, a race a player already has XP for keeps it.
- **CSDM (deathmatch).** No rounds and no bomb: you come back a second after dying, protected for two seconds or until
  you fire, with full armour, grenades and the guns you chose. In the browser, pick them on the bar that shows when you
  spawn, or press <kbd>B</kbd> for the whole list; in the desktop game a menu asks, and `/guns` opens it again.
- **GunGame.** Everyone starts on the Glock and climbs a ladder of 23 weapons. A knife kill takes a level from the
  victim; one on the last level, the knife's, wins, and a new race starts on the same map. Nothing can be bought or
  picked up. Its cog chooses the **Kills per level** each gun takes: **2**, the default, for a race of 44 kills, **1**
  for 23 or **3** for 65. The grenade and the knife take one each.

CSDM's and GunGame's cogs also choose the **Mode**. **Free for all**, the default, makes everyone an enemy, and players
come back at a spawn of either team away from everyone else. **Teams** is terrorists against counter-terrorists, each
back at their own spawns.

A listed server's mode shows on [Servers](/servers/): Classic without a game mode, or Zombie Plague, Warcraft 3,
CSDM or GunGame.

## Vote kick

Start one while dead from `/votekick` in chat or `votekick` in the console. You need 5 kills, and may start one vote
every 5 minutes. Your team's other players get 30 seconds to vote; it passes with 60% and at least 2 yes votes, so a
team needs 3 people. The player is kept out for 5 minutes. Admins can't be voted off.

## High ping kicker

When it's on, each player's ping is checked every 10 seconds. Above the limit, they're warned in chat; if it stays
above for 30 seconds, they're kicked, and everyone sees why. Its cog chooses the **Ping limit**: **200 ms**, the
default, for most servers, **150 ms** for players near the server, or **300 ms** for players far away or on slow
connections. One check within the limit starts the count again. Admins and moderators are never kicked, and no one is
checked in their first 30 seconds after joining or a map change. To change the limits on a running server until it
starts again, set `frag16_maxping`, `frag16_ping_checks` and `frag16_ping_interval` in its console. Packet loss has no
limit until you set `frag16_maxloss` to a percentage; players losing more than that are then warned and kicked in the
same way.
