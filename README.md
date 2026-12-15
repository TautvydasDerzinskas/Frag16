<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/logo-dark.png">
  <img src="docs/assets/readme/logo-light.png" alt="Frag16" width="360">
</picture>

<h3>YOUR OWN CS 1.6 SERVER.</h3>

<p>Self-hosted. Free. No account. The classic is back.</p>

<p>
  <a href="https://frag16.com/"><img src="https://img.shields.io/badge/Frag16.com-857818?logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMjggMTI4Ij48ZyBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iMTAiPjxjaXJjbGUgY3g9IjY0IiBjeT0iNjQiIHI9IjQ2Ii8%2BPHBhdGggZD0iTTY0IDR2MjRNNjQgMTAwdjI0TTQgNjRoMjRNMTAwIDY0aDI0Ii8%2BPC9nPjxwYXRoIGZpbGw9IiNmZmYiIGQ9Ik00NiA0Mkg1N1Y4Nkg0NlY1NEgzOVY0OVoiLz48cGF0aCBmaWxsPSIjZmZmIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiIGQ9Ik05MCA0Mkg3MEw2NCA0OFY4MEw3MCA4Nkg4NEw5MCA4MFY2NEw4NCA1OEg3M1Y1MUg5MFpNNzMgNjdIODFWNzdINzNaIi8%2BPC9zdmc%2B" alt="Frag16.com"></a>
  <a href="https://frag16.com/servers/"><img src="https://img.shields.io/badge/Servers-4c5844" alt="Servers"></a>
  <a href="https://frag16.com/downloads/"><img src="https://img.shields.io/badge/Downloads-4c5844" alt="Downloads"></a>
  <a href="https://frag16.com/docs/"><img src="https://img.shields.io/badge/Docs-4c5844" alt="Docs"></a>
  <a href="docs/FEATURES.md"><img src="https://img.shields.io/badge/Features-4c5844" alt="Features"></a>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/chip-divider-dark.svg"><img src="docs/assets/readme/chip-divider-light.svg" width="13" height="20" alt=""></picture>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest"><img src="https://img.shields.io/github/v/release/TautvydasDerzinskas/Frag16?label=Release&color=857818" alt="Latest release"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/TautvydasDerzinskas/Frag16/ci.yml?branch=main&label=CI" alt="CI on main"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/pkgs/container/frag16-server"><img src="https://img.shields.io/badge/Docker-frag16--server-4c5844?logo=docker&logoColor=white" alt="Docker image: frag16-server"></a>
  <a href="https://frag16.com/downloads/"><img src="https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-4c5844" alt="Windows, macOS and Linux"></a>
  <a href="https://github.com/sponsors/TautvydasDerzinskas"><img src="https://img.shields.io/badge/Sponsor-c4b550?logo=githubsponsors&logoColor=white" alt="Sponsor"></a>
</p>

<p>
  <a href="https://frag16.com/servers/"><img src="https://img.shields.io/badge/%E2%96%B6%20Play%20CS%201.6%20in%20your%20browser-958831" alt="Play CS 1.6 in your browser, on frag16.com"></a>
  <picture><source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/chip-divider-dark.svg"><img src="docs/assets/readme/chip-divider-light.svg" width="13" height="20" alt=""></picture>
  Nothing to install: pick a server on frag16.com and press <b>Play</b>
</p>

</div>

## About

Counter-Strike 1.6 is still one of the best shooters ever made, but hosting it used to mean dedicated server
tools, config files and a plugin manager. Frag16 does that part for you.

**Frag16 Self-hosted Server** runs a real Counter-Strike 1.6 server in one Docker container on a home server or a
small VPS, or as a desktop app on your own computer. You pick the map, the rules, the plugins and the bots on a clean
control page, and press Start. Then press **Play**: the game opens in a browser tab and joins your server, with
nothing to install. Friends on your network can join from their browsers too. Once you open the game port, your
server is listed on [frag16.com](https://frag16.com/servers/), where anyone can play it in the browser, in
[Frag16's game client](docs/client-app.md) or in another Xash3D client.

It's free, needs no account, and keeps working offline.

## Screenshots

Each slideshow goes through the pictures beside it. Click a picture to open it full size.

### Docker: the control page

<!-- readme-art:docker -->
<table>
  <tr>
    <td><img src="docs/assets/readme/slides/docker.webp" width="485" alt="The control page, a screen at a time: Servers, Server, Console, Players, Maps, Plugins, Settings and Play"></td>
    <td align="center">
      <a href="apps/site/src/assets/shots/control/servers.webp"><img src="docs/assets/readme/thumbs/docker-servers.webp" width="133" alt="Servers: Every server in the container, with its map, players and port"></a>
      <a href="apps/site/src/assets/shots/control/server.webp"><img src="docs/assets/readme/thumbs/docker-server.webp" width="133" alt="Server: Change the map live; players, uptime and the console's latest lines"></a><br>
      <a href="apps/site/src/assets/shots/control/console.webp"><img src="docs/assets/readme/thumbs/docker-console.webp" width="133" alt="Console: The live console, and any server command"></a>
      <a href="apps/site/src/assets/shots/control/players.webp"><img src="docs/assets/readme/thumbs/docker-players.webp" width="133" alt="Players: Who's on, their role and score; kick, ban or make someone an admin"></a><br>
      <a href="apps/site/src/assets/shots/control/maps.webp"><img src="docs/assets/readme/thumbs/docker-maps.webp" width="133" alt="Maps: The map rotation, in order, with minutes for each map"></a>
      <a href="apps/site/src/assets/shots/control/plugins.webp"><img src="docs/assets/readme/thumbs/docker-plugins.webp" width="133" alt="Plugins: Ultimate Sounds, StatsX, vote kick and the game modes, one switch each"></a><br>
      <a href="apps/site/src/assets/shots/control/settings.webp"><img src="docs/assets/readme/thumbs/docker-settings.webp" width="133" alt="Settings: Name, starting map, players, game rules, bots and admins"></a>
      <a href="apps/site/src/assets/shots/control/play.webp"><img src="docs/assets/readme/thumbs/docker-play.webp" width="133" alt="Play: Play it in a browser tab, after choosing a name, spray, crosshair and graphics"></a>
    </td>
  </tr>
</table>
<!-- /readme-art:docker -->

### Server app

<!-- readme-art:server-app -->
<table>
  <tr>
    <td><img src="docs/assets/readme/slides/server-app.webp" width="555" alt="Frag16 Server's desktop app on Windows, macOS and Linux: the Server tab, Plugins and Bots"></td>
    <td align="center">
      <a href="apps/site/src/assets/shots/apps/server-windows.webp"><img src="docs/assets/readme/thumbs/server-app-server.webp" width="200" alt="Server (Windows): Online on de_dust2 with 12 bots: uptime, the next map and the console"></a><br>
      <a href="apps/site/src/assets/shots/apps/server-macos.webp"><img src="docs/assets/readme/thumbs/server-app-plugins.webp" width="200" alt="Plugins (macOS): Ultimate Sounds, StatsX, vote kick and the game modes, one switch each"></a><br>
      <a href="apps/site/src/assets/shots/apps/server-linux.webp"><img src="docs/assets/readme/thumbs/server-app-bots.webp" width="200" alt="Bots (Linux): Bots fill the server to 12 and leave as people join; their skill and team"></a>
    </td>
  </tr>
</table>
<!-- /readme-art:server-app -->

### Game client

<!-- readme-art:client -->
<table>
  <tr>
    <td><img src="docs/assets/readme/slides/client.webp" width="527" alt="Frag16's game client: profiles, a profile's settings and frag16.com's servers, then Classic, Zombie Plague and Warcraft 3 in game"></td>
    <td align="center">
      <a href="apps/site/src/assets/shots/apps/client-macos.webp"><img src="docs/assets/readme/thumbs/client-profiles.webp" width="112" alt="Who's playing? (macOS): Each player on the computer has a profile: pick yours, then Next"></a>
      <a href="apps/site/src/assets/shots/apps/client-linux.webp"><img src="docs/assets/readme/thumbs/client-profile-settings.webp" width="112" alt="Profile settings (Linux): A profile's spray, crosshair, controls and graphics"></a><br>
      <a href="apps/site/src/assets/shots/apps/client-windows.webp"><img src="docs/assets/readme/thumbs/client-servers.webp" width="112" alt="Servers (Windows): Every server on frag16.com, by game mode, with its ping"></a>
      <a href="apps/site/src/assets/shots/game/classic-mega-kill.webp"><img src="docs/assets/readme/thumbs/client-classic-mega-kill.webp" width="112" alt="Classic (de_dust2): Ultimate Sounds calls a mega kill as a teammate fires an M4A1"></a><br>
      <a href="apps/site/src/assets/shots/game/classic-bomb-planted.webp"><img src="docs/assets/readme/thumbs/client-classic-bomb-planted.webp" width="112" alt="Classic (de_dust2): The bomb is planted at A, dual Elites drawn"></a>
      <a href="apps/site/src/assets/shots/game/classic-multi-kill.webp"><img src="docs/assets/readme/thumbs/client-classic-multi-kill.webp" width="112" alt="Classic (de_dust2): A multi kill, a Steyr AUG and the round timer counting the bomb"></a><br>
      <a href="apps/site/src/assets/shots/game/zombie-infected.webp"><img src="docs/assets/readme/thumbs/client-zombie-infected.webp" width="112" alt="Zombie Plague: You're infected: choose a zombie class"></a>
      <a href="apps/site/src/assets/shots/game/zombie-night-vision.webp"><img src="docs/assets/readme/thumbs/client-zombie-night-vision.webp" width="112" alt="Zombie Plague: Zombies charge the last human, seen through night vision"></a><br>
      <a href="apps/site/src/assets/shots/game/war3-killing-spree.webp"><img src="docs/assets/readme/thumbs/client-war3-killing-spree.webp" width="112" alt="Warcraft 3: A killing spree wins the round, and the Orcish Horde earns 20 XP"></a>
      <a href="apps/site/src/assets/shots/game/war3-select-race.webp"><img src="docs/assets/readme/thumbs/client-war3-select-race.webp" width="112" alt="Warcraft 3: Choosing a race: Undead, Human, Orc or Night Elf, or a hero"></a>
    </td>
  </tr>
</table>
<!-- /readme-art:client -->

## Features

- **[A real CS 1.6 server](docs/FEATURES.md#a-real-counter-strike-16-server)**: Xash3D FWGS with ReGameDLL, Metamod-P
  and AMX Mod X, in Docker or on your computer
- **[One control page](docs/FEATURES.md#the-control-page)**: up to 8 servers, the map live, the console and the
  players, on a phone too
- **[Game modes](docs/FEATURES.md#game-modes)**: Zombie Plague, Warcraft 3, CSDM and GunGame, one switch each
- **[Plugins built in](docs/FEATURES.md#plugins)**: Ultimate Sounds, StatsX, vote kick, grenade drops and more
- **[Bots that make room](docs/FEATURES.md#bots-and-game-rules)**: they fill the server and leave as people join
- **[Admins without Steam](docs/FEATURES.md#admins-without-steam)**: invite codes, and a menu in the game
- **[Play anywhere](docs/FEATURES.md#play-in-the-browser)**: in a browser tab, or in
  [Frag16's game client](docs/FEATURES.md#frag16s-game-client)
- **[Private, local or listed](docs/FEATURES.md#private-local-or-listed)**: your computer, your network, or
  frag16.com's server list

**[More features…](docs/FEATURES.md)**

## Installation

<!-- readme-art:cards-install -->
<p align="center">
  <a href="#host-with-docker"><img src="docs/assets/readme/cards/docker.webp" width="263" alt="Host with Docker: recommended. One container: up to 8 servers, the control page and browser play. The steps are below"></a>
  <a href="docs/server-app.md"><img src="docs/assets/readme/cards/server-app.webp" width="263" alt="Frag16 Server app for Windows, macOS and Linux: host from your own computer. Downloads and guide"></a>
  <a href="docs/client-app.md"><img src="docs/assets/readme/cards/client.webp" width="263" alt="Frag16's game client for Windows, macOS and Linux: play any server on frag16.com. Downloads and guide"></a>
</p>
<!-- /readme-art:cards-install -->

Docker is the way to host: one container runs up to 8 servers, the control page and browser play. The
[server app](docs/server-app.md) hosts one server from your own computer, and the [game client](docs/client-app.md)
plays any server frag16.com lists. Every download is also on [frag16.com](https://frag16.com/downloads/) and the
[releases page](https://github.com/TautvydasDerzinskas/Frag16/releases).

### Host with Docker

Everything runs in **one container**: up to 8 game servers (Xash3D FWGS with ReGameDLL, Metamod-P, AMX Mod X and
YaPB bots), the control page and the browser play page. There's no database or second service to set up.

**You need** an x64 (amd64) machine with Docker and about 2 GB of free disk. Linux is the supported host: a home
server or a small VPS is plenty. Docker Desktop on Windows and Intel Macs runs it too; Apple Silicon Macs can only
emulate it, so use the [server app](docs/server-app.md) there.

1. **Start it.** Run the install script on the machine: it checks for Docker and its Compose plugin, writes the
   `compose.yaml` below into `./frag16` and starts it ([read it](apps/site/public/install.sh)).

   ```sh
   curl -fsSL https://frag16.com/install.sh | sh
   ```

   Or by hand: save this as `compose.yaml` and run `docker compose up -d`:

   ```yaml
   services:
     frag16-server:
       image: ghcr.io/tautvydasderzinskas/frag16-server:latest
       container_name: frag16-server
       restart: unless-stopped
       ports:
         - "8080:8080"                   # the control page: keep it private (see below)
         - "27015-27022:27015-27022/udp" # the game servers, a port each
         - "27015-27022:27015-27022/tcp" # frag16.com's check that a listed server is reachable
       volumes:
         - frag16-server:/data
   volumes:
     frag16-server:
   ```

   <details>
   <summary>Or with <code>docker run</code></summary>

   ```sh
   docker run -d --name frag16-server --restart unless-stopped \
     -p 8080:8080 -p 27015-27022:27015-27022/udp -p 27015-27022:27015-27022/tcp -v frag16-server:/data \
     ghcr.io/tautvydasderzinskas/frag16-server:latest
   ```

   </details>

2. **Open the page** at `http://<the machine's address>:8080/`. It lists the container's servers: one to start
   with. On the first run it offers to download the game data from Steam (anonymously, about 800 MB) into the
   volume. If you already have the game files, mount the folder holding `valve/` and `cstrike/` at `/data/game`
   instead (`/path/to/Half-Life:/data/game:ro`).
3. **Start the server**: **Open** it from the list, pick a map, a game mode, plugins and bots, then press
   **Start**. Players on your own network can join straight away.
4. **Play from the browser.** While a server is online, **Play** on its row, or in its page's header, opens the
   game in a new tab (`/servers/1/play/` for the first) and joins that server. The first join downloads about
   150 MB of game files from the container. The browser keeps them for next time when the page is on `localhost` or
   HTTPS; over plain HTTP on another address it downloads them again on each join.

#### Run several servers

One container runs up to 8 servers, say a Classic, a War3FT and a Zombie Plague one, all on the same page.
**Add a server** on the list: choose its mode, name, port and players, and whether its rules, bots and maps start
from the mode's defaults or from a server you already have. Each server needs a port of its own; the page checks as
you type that no other server (and not the page) has it, and offers the next free one.

The setup above publishes 27015 to 27022, a port for each of the 8. Docker passes on only the ports it published
when the container started, so a server on any other port needs that port published too: the list's **Ports to
publish** gives the lines for every server you have, then `docker compose up -d` recreates the container. The
servers share the game data and the version check; each keeps its own settings, maps, plugins, admins and console,
the first where it always was in the volume and the others under `/data/servers/<number>/`.

#### Make it public

Your servers stay on your own network until you let their game ports through. To let players on the internet in,
open **only the game ports, 27015 to 27022 (or just those your servers use), for UDP and TCP**. Players join over
UDP; frag16.com checks over TCP that a server answers before it lists it.

1. **Publish them from the container.** The setup above already does (`27015-27022:27015-27022/udp` and
   `27015-27022:27015-27022/tcp`). Use the same numbers on both sides.
2. **Allow them through the machine's firewall**, for example `sudo ufw allow 27015:27022/udp` and
   `sudo ufw allow 27015:27022/tcp` on Ubuntu.
3. **Forward them at your router**: ports 27015 to 27022, UDP and TCP, to the machine's address on your network. On
   a VPS there's no router; check your provider's firewall rules instead.
4. **Get listed.** Each server shows up on [frag16.com's server list](https://frag16.com/servers/) and in Xash3D's
   internet server list (its master servers) unless you set `FRAG16_LISTED=0`. frag16.com lists one only once it
   answers from the internet, checks it again every few minutes, and drops it when it stops; the list and the
   server's page say whether it's listed, or why not. Unlisted, friends still join by address.
5. **Join from anywhere**: **Play** on your server on frag16.com's list plays it in the browser or in
   [Frag16's game client](docs/client-app.md). Or use a
   [Xash3D FWGS client with CS16Client](https://github.com/FWGS/cs16-client#installation):
   `connect <your public IP>:27015` in its console, with the server's own port. Steam's Counter-Strike 1.6 can't
   join Xash3D servers.

Never forward port 8080: that's the control page. If your router's WAN address differs from your public IP, your
provider uses carrier-grade NAT and port forwarding can't reach you; a small VPS works instead. A server on a port
outside 27015 to 27022 needs that port published, allowed and forwarded too, on UDP and TCP.

#### Security and updates

The control page starts unlocked. Keep port 8080 private. On the server list, choose **Admin lock → Set password**
to protect all server controls. [Set up the lock and remote access](docs/control-page-private.md) before sharing links.

<!-- readme-art:cards-docker -->
<p align="center">
  <a href="docs/control-page-private.md"><img src="docs/assets/readme/cards/private.webp" width="400" alt="Keep the control page private with the admin lock, an SSH tunnel or an HTTPS reverse proxy"></a>
  <a href="docs/updating-and-settings.md"><img src="docs/assets/readme/cards/updates.webp" width="400" alt="Updating and settings: how Frag16 Server tells you about a new release, how to update, and the container's variables"></a>
</p>
<!-- /readme-art:cards-docker -->

More detail is in [apps/server/README.md](apps/server/README.md#docker).

## Contributing

Bug reports and ideas are welcome in [Issues](https://github.com/TautvydasDerzinskas/Frag16/issues). The code is
proprietary, so code changes come from its owner and the people the owner invites. How the repository is laid out,
run and released is in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Support

If Frag16 is useful to you, consider supporting its development:

- [GitHub Sponsors](https://github.com/sponsors/TautvydasDerzinskas)
- [Buy Me a Coffee](https://buymeacoffee.com/TautvydasDerzinskas)

## Licence

Proprietary: all rights reserved (see [LICENSE](LICENSE)). You may run the official Frag16 Self-hosted Server
releases to host servers; you may not copy, change, reuse or redistribute the code. Counter-Strike and Half-Life
are Valve's; Frag16 ships none of Valve's game files.
