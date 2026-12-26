---
title: Bots and game rules
description: YaPB bots that fill empty slots and make room for people, and the game rules you can change without config files.
order: 5
---

## Bots

Bots are [YaPB](https://github.com/yapb/yapb). They fill the server to the number you choose: with **Fill to 6** and 3
people online, 3 bots play, and one leaves each time a person joins. One slot always stays free for the next person.
An empty server has no bots: they come with the first person and leave with the last, unless **Play on an empty
server** is on.

Skill runs from Newbie to Godlike. **Bots' team** applies to bots that join after the change; the other settings apply
at once. The control page counts people and bots apart, for example `3 + 3 bots / 22`.

Frag16's map pack brings a navigation graph for most of its maps. For a map without one, YaPB downloads one from its
graph database, or makes its own the first time bots play it. Nothing is uploaded.

## Game rules

**Rules** (in Docker, under **Manage**) holds friendly fire, the tactical shield, the bomb countdown, team balance, all talk,
flashlight, footsteps, kicking team killers and what dead players may watch, plus:

| Rule | Range |
| --- | --- |
| Round time | 1–9 minutes |
| Freeze time | 0–15 seconds |
| Buy time | 15 seconds to 5 minutes |
| Start money | $800–$16,000 |

New servers use Counter-Strike 1.6's defaults, except for rounds of 2 minutes 30 seconds, 3 seconds of freeze time, 30
seconds to buy, no shield, the bomb countdown, and dead players kept to their own team in first person.

Saving while the server runs changes only what you changed, and nothing restarts. Each rule's tag says when it takes
effect: **now**, **next round**, or for start money **new players**, since players already in a team keep their money.

The shield rule and the bomb countdown need AMX Mod X. Zombie Plague sets flashlight and buy time itself, so those are
locked while it's on.
