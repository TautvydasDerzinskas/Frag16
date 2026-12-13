---
title: Plugins and game modes
description: The AMX Mod X plugins that come with the server, and the Zombie Plague and Warcraft 3 game modes.
order: 3
---

Frag16 Self-hosted Server comes with AMX Mod X, built for Apple Silicon, Linux x64 and Windows x64. Open **Plugins**
while the server is stopped. Each switch saves at once; start the server again to apply it.

| Plugin | Default | What it does |
| --- | --- | --- |
| Ultimate Sounds | On | Announces round starts, kill streaks and last-player moments. |
| StatsX | On | Round totals, team scores, best score and most damage. Players type `/rank`, `/top15`, `/me` and more. |
| Vote kick | On | A dead player with 5 kills can ask their team to vote a teammate off. |
| Grenade drops | On | <kbd>G</kbd> drops the grenade in hand for someone else; the dead drop all of theirs. |
| Admins | On | Owners, admins and moderators with an in-game menu. See [Admins](/docs/admins/). |
| Zombie Plague | Off | Game mode: Infection. Needs two or more live players. |
| Warcraft 3 Frozen Throne | Off | Game mode: nine races, XP, skills, ultimates and a shop. Type `/war3menu` in chat. |
| Welcome message | Off | Greets people in chat when they join. |
| Server info | Off | Answers `/server` in chat with the map and player count. |

## Game modes

Zombie Plague and Warcraft 3 each change the whole game, so only one runs at a time: turning one on turns the other
off.

- **Zombie Plague (Infection).** One random player starts as a zombie. Zombies infect humans on contact; the last
  human takes normal damage so the round can end. This port has the Infection mode only, with the standard models.
- **Warcraft 3 Frozen Throne.** Players pick one of nine races, earn XP for kills and objectives, and unlock skills, an
  ultimate and shop items. XP isn't kept between maps.

A listed server's mode shows on [Servers](/servers/): Classic without a game mode, or Zombie Plague or Warcraft 3.

## Vote kick

Start one while dead from `/votekick` in chat or `votekick` in the console. You need 5 kills, and may start one vote
every 5 minutes. Your team's other players get 30 seconds to vote; it passes with 60% and at least 2 yes votes, so a
team needs 3 people. The player is kept out for 5 minutes. Admins can't be voted off.
