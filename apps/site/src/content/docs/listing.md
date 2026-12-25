---
title: Get listed on frag16.com
description: How a server joins the list on Servers, what frag16.com checks, and what each message on the control page means.
order: 3
---

A server shows up on [Servers](/servers/) while it's online, set to be listed, and reachable from the internet.
Nothing to sign up for.

## How it works

1. **Turn on listing.** In the desktop app choose **General › Who can join › Internet, listed publicly**. The Docker image
   lists by default; `FRAG16_LISTED=0` turns it off.
2. **The server registers when it comes online.** It sends the game port, shared services port and browser
   certificate fingerprints. The registry takes the host's IPv4 address from the connection.
3. **frag16.com checks it.** It asks for the game's status on TCP 27023 by default. Allow UDP on the same
   number for browsers and UDP on each game port for native players. A successful status check only verifies TCP.
4. **It stays checked.** frag16.com checks every listed server every 3 minutes. After two failed checks a server leaves
   the list; when it stops, the server takes itself off straight away.

The control page shows how it went under the server's address: **Listed on frag16.com**, or what to fix.

## What the messages mean

| Message | What to do |
| --- | --- |
| Not reachable from the internet at … | Forward TCP and UDP 27023 at the router and allow both through the firewall. Publish both in Docker. |
| Port … answered, but not as a Frag16 Server. | Another program is on that TCP port, or the router forwards it to another computer. |
| TCP port … is in use, so frag16.com can't check this server. | Another program on this computer uses the TCP port. Close it, or change `FRAG16_SERVICES_PORT` and forward the new port. Until then, players' games download a map's files from the server slowly. |
| Can't reach frag16.com right now | This computer couldn't reach frag16.com. The server tries again by itself. |
| One address can list 8 servers. | Stop listing one of the others first. |

If your router's WAN address differs from your public IP, your provider uses carrier-grade NAT, and nothing from the
internet can reach you; a small VPS works instead. frag16.com lists IPv4 addresses, which every client can join.

## Finding a server

[Servers](/servers/) lists the busiest servers first. Click **Server**, **Mode**, **Map** or **Players** to sort,
and click again to reverse the order. On a phone, use **Sort**. Hover over a flag, focus it with the keyboard or tap
it to see where the server is hosted. A globe means the location is unknown.

The badge under the server name shows the [game mode](/docs/plugins/). Use the **Mode** filter to pick Classic,
Zombie Plague, Warcraft 3, CSDM or GunGame. A server from a newer release than
the site shows as **Other mode** until the site knows its mode. The page's address keeps the mode and the sort, so you
can share the list as you see it. Each server shows a small picture of its map: our own renders of the 25 stock maps
and Frag16's map pack, or the map's name for any other. The same picture fills the play page's loading screen.

## What's public

The list shows each server's name, map, player and bot counts, slots, game mode, address, country and Frag16 version.
Nothing about the players on it.

To stay off frag16.com but keep Xash3D's own server list, set `FRAG16_REGISTRY=0`.
