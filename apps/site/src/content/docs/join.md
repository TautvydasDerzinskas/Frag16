---
title: Join a server
description: Frag16's game client, another Xash3D client, or the browser, and how to connect to a server by its address.
order: 1
---

The easiest way in is [Frag16's game client](/docs/client/): on [Servers](/servers/), press **Play** on a server, then
**Play on downloaded client**. The client gets the game files on its first run and joins the server, nothing else to
set up.

Frag16 servers run on [Xash3D FWGS](https://github.com/FWGS/xash3d-fwgs), an open engine for Half-Life games, so any
Xash3D client joins them too. Steam's Counter-Strike 1.6 can't join Xash3D servers.

## With another Xash3D client

You need:

- **A Xash3D FWGS client with CS16Client.** The
  [cs16-client installation guide](https://github.com/FWGS/cs16-client#installation) covers Windows, macOS, Linux and
  Android.
- **Your own Counter-Strike 1.6 game files**: the `valve/` and `cstrike/` folders from a copy you own.

Then connect:

1. Find a server on [Servers](/servers/) and press **Copy** next to its address.
2. Start the game, open the console (the <kbd>~</kbd> key) and type `connect` with the address:

   ```
   connect 203.0.113.7:27015
   ```

On the host's own network, use the host's local address instead, for example `connect 192.168.1.20:27015`. On the
computer running the server, `connect 127.0.0.1:27015` works.

## In the browser

A server hosted with Docker has a **Play** button on its control page that opens the game in a browser tab and joins
it, with nothing to install. Playing from frag16.com itself is coming.
