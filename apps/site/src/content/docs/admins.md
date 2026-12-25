---
title: Admins
description: Owners, admins and moderators without Steam accounts, by invite code, with an in-game menu.
order: 6
---

Admins come in three roles:

- **Moderators** slap, slay, move players between teams, kick, ban for up to a day and start a map vote.
- **Admins** can also change the map, restart the round or the whole map (scores, GunGame levels, Quick War3FT XP and the map timer start over; Saved XP, bans and roles stay), add and remove bots, ban for longer and make moderators.
- **Owners** can also make admins and take roles away. Only the host makes owners.

No one can act on another admin in the game, and every action is announced in chat.

## Become the owner

1. On the control page, open **Admins** (in Docker, under **Manage**), choose **Owner** and **Create invite code**.
2. Within 10 minutes, type `/admin` and the code in the game's chat. No one else sees it.

The same page lists the admins, cancels invite codes, adds desktop players by name and password, and lifts bans. On
the **Players** tab, each player's ⋯ menu gives them a role, moves them to a team, kicks or bans them. Changes apply at
once, while the server runs or not.

## In the game

Admins open their menu with <kbd>~</kbd> or <kbd>F2</kbd> to kick, ban, slap, change the map and start votes. While they
are dead or spectating, the browser and desktop clients show a hint with both keys in the bottom-right corner.

## Without Steam

There are no Steam accounts. The browser client gives each player a secret of its own for each server, which the
server keeps only as a hash. Desktop clients sign in by name and password (`setinfo _pw`), and the name is then
reserved.
