<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/logo-dark.png">
  <img src="docs/assets/readme/logo-light.png" alt="Frag16" width="360">
</picture>

<h3>YOUR OWN CS 1.6 SERVER.</h3>

<p>Self-hosted. Free. No account. The classic is back.</p>

<p>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest"><img src="https://img.shields.io/github/v/release/TautvydasDerzinskas/Frag16?label=release&color=857818" alt="Latest release"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/TautvydasDerzinskas/Frag16/ci.yml?branch=main&label=CI" alt="CI on main"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/pkgs/container/frag16-server"><img src="https://img.shields.io/badge/Docker-frag16--server-4c5844?logo=docker&logoColor=white" alt="Docker image"></a>
  <img src="https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-4c5844" alt="Windows, macOS and Linux">
  <a href="https://github.com/sponsors/TautvydasDerzinskas"><img src="https://img.shields.io/badge/Sponsor-c4b550?logo=githubsponsors&logoColor=white" alt="Sponsor"></a>
</p>

</div>

## About

Counter-Strike 1.6 is still one of the best shooters ever made, but hosting it used to mean dedicated server
tools, config files and a plugin manager. Frag16 does that part for you.

**Frag16 Self-hosted Server** runs a real Counter-Strike 1.6 server in one Docker container on a home server or a
small VPS, or as a desktop app on your own computer. You pick the map, the rules, the plugins and the bots on a clean
control page, and press Start. Then press **Play**: the game opens in a browser tab and joins your server, with
nothing to install. Friends on your network can join from their browsers too. Once you open the game port, your
server is listed on [frag16.com](https://frag16.com/servers) and anyone can join it with **Frag16's game client** or
another Xash3D client.

It's free, needs no account, and keeps working offline.

## Screenshots

<p align="center">
  <img src="docs/assets/readme/dashboard.png" width="810" alt="The control page: map, players, uptime, the live console and the server's status">
</p>

<p align="center">
  <img src="docs/assets/readme/plugins.png" width="400" alt="Plugins: Ultimate Sounds, StatsX, vote kick, grenade drops, admins, and the Zombie Plague and Warcraft 3 game modes">
  <img src="docs/assets/readme/settings.png" width="400" alt="Game rules: friendly fire, round, freeze and buy time, start money, all talk and more">
</p>

<p align="center">
  <img src="docs/assets/readme/play.jpg" width="810" alt="Counter-Strike 1.6 in the browser on de_dust2, with Frag16's HUD">
</p>

## Download

<p align="center">
  <a href="#host-with-docker"><img src="docs/assets/readme/host-with-docker.png" width="600" alt="Host with Docker: self-hosted, recommended. One container: up to 8 servers, the control page and the browser play page"></a>
</p>

<p align="center"><b>Or run the server on your computer</b></p>

<p align="center">
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-server-windows-x64.exe"><img src="docs/assets/readme/download-windows.png" width="196" alt="Download Frag16 Server for Windows (x64 installer)"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-server-macos-arm64.dmg"><img src="docs/assets/readme/download-macos.png" width="196" alt="Download Frag16 Server for macOS (Apple Silicon)"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-server-linux-x64.AppImage"><img src="docs/assets/readme/download-linux.png" width="196" alt="Download Frag16 Server for Linux (x64 AppImage)"></a>
</p>

<p align="center"><b>Play: Frag16's game client</b></p>

<p align="center">
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-client-windows-x64.exe"><img src="docs/assets/readme/download-client-windows.png" width="196" alt="Download Frag16's game client for Windows (x64 installer)"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-client-macos-arm64.dmg"><img src="docs/assets/readme/download-client-macos.png" width="196" alt="Download Frag16's game client for macOS (Apple Silicon)"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-client-linux-x64.AppImage"><img src="docs/assets/readme/download-client-linux.png" width="196" alt="Download Frag16's game client for Linux (x64 AppImage)"></a>
</p>

<p align="center">All downloads, with release notes, are on the <a href="https://github.com/TautvydasDerzinskas/Frag16/releases">releases page</a>.</p>

## Host with Docker

Everything runs in **one container**: up to 8 game servers (Xash3D FWGS with ReGameDLL, Metamod-P, AMX Mod X and
YaPB bots), the control page and the browser play page. There's no database or second service to set up.

**You need** an x64 (amd64) machine with Docker and about 2 GB of free disk. Linux is the supported host: a home
server or a small VPS is plenty. Docker Desktop on Windows and Intel Macs runs it too; Apple Silicon Macs can only
emulate it, so use the desktop app there.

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

### Run several servers

One container runs up to 8 servers, say a Classic, a War3FT and a Zombie Plague one, all on the same page.
**Add a server** on the list: choose its mode, name, port and players, and whether its rules, bots and maps start
from the mode's defaults or from a server you already have. Each server needs a port of its own; the page checks as
you type that no other server (and not the page) has it, and offers the next free one.

The setup above publishes 27015 to 27022, a port for each of the 8. Docker passes on only the ports it published
when the container started, so a server on any other port needs that port published too: the list's **Ports to
publish** gives the lines for every server you have, then `docker compose up -d` recreates the container. The
servers share the game data and the version check; each keeps its own settings, maps, plugins, admins and console,
the first where it always was in the volume and the others under `/data/servers/<number>/`.

### Make it public

Your servers stay on your own network until you let their game ports through. To let players on the internet in,
open **only the game ports, 27015 to 27022 (or just those your servers use), for UDP and TCP**. Players join over
UDP; frag16.com checks over TCP that a server answers before it lists it.

1. **Publish them from the container.** The setup above already does (`27015-27022:27015-27022/udp` and
   `27015-27022:27015-27022/tcp`). Use the same numbers on both sides.
2. **Allow them through the machine's firewall**, for example `sudo ufw allow 27015:27022/udp` and
   `sudo ufw allow 27015:27022/tcp` on Ubuntu.
3. **Forward them at your router**: ports 27015 to 27022, UDP and TCP, to the machine's address on your network. On
   a VPS there's no router; check your provider's firewall rules instead.
4. **Get listed.** Each server shows up on [frag16.com's server list](https://frag16.com/servers) and in Xash3D's
   internet server list (its master servers) unless you set `FRAG16_LISTED=0`. frag16.com lists one only once it
   answers from the internet, checks it again every few minutes, and drops it when it stops; the list and the
   server's page say whether it's listed, or why not. Unlisted, friends still join by address.
5. **Join from anywhere** with [Frag16's game client](#play-with-frag16s-game-client): **Play** on your server on
   frag16.com's list. Or with a [Xash3D FWGS client with CS16Client](https://github.com/FWGS/cs16-client#installation):
   `connect <your public IP>:27015` in its console, with the server's own port. Steam's Counter-Strike 1.6 can't
   join Xash3D servers.

Never forward port 8080: that's the control page. If your router's WAN address differs from your public IP, your
provider uses carrier-grade NAT and port forwarding can't reach you; a small VPS works instead. A server on a port
outside 27015 to 27022 needs that port published, allowed and forwarded too, on UDP and TCP.

### Keep the control page private

The control page has no sign-in yet: anyone who can open port 8080 can add, start, stop and reconfigure servers, type
console commands and play from the browser. Publish it only to a network you trust, or bind it to the machine
(`"127.0.0.1:8080:8080"`) and reach it through an SSH tunnel (`ssh -L 8080:localhost:8080 you@server`).

Behind a reverse proxy (nginx, Caddy, Traefik), proxy to port 8080 and pass WebSocket upgrades through, since browser
play uses a WebSocket at each server's `/servers/<number>/play/socket`. HTTPS on the proxy also lets the browser keep
the game files between joins.

### Updating and settings

Frag16 Server checks GitHub for a new release at start and every 6 hours. The bell in the header, and the version at
the end of the status bar, open **Updates**: whether a newer release is out, how to update, and what each release
brought. Offline or on a LAN it says it couldn't check, and still shows the notes it read before.

Run `docker compose pull && docker compose up -d`. Settings, the engine and the game data stay in the volume; back it
up to keep them. The servers that were running when the container stopped start again with the new one. `latest` is always the newest release, and each release is also tagged with its version (such as
`:0.1.0`) and its minor line (`:0.1`, which takes that line's fixes) to stay on one.

| Variable | Default | What it does |
| --- | --- | --- |
| `FRAG16_LISTED` | listed | `0` keeps every server off frag16.com's list and Xash3D's master servers |
| `FRAG16_REGISTRY` | frag16.com | `0` keeps a listed server off frag16.com's list only |
| `FRAG16_GAME_DATA` | unset | `steam` downloads missing game data at start, for hosts that never open the page |
| `FRAG16_WEB_PORT` | `8080` | The control page's TCP port inside the container |

More detail is in [apps/server/README.md](apps/server/README.md#docker).

## The desktop app

The desktop app runs the server on the computer it's installed on, and keeps hosting from the menu bar or system tray
when you close its window. On the first run, **Set up server** downloads the engine; you point it at your own
Counter-Strike 1.6 game files (a folder holding `valve/` and `cstrike/`).

- **macOS** (Apple Silicon): the app isn't notarized yet, so the first time, right-click it and choose **Open**, or
  allow it under **System Settings › Privacy & Security**.
- **Windows** (x64): if SmartScreen stops the installer, choose **More info › Run anyway**.
- **Linux** (x64): make the AppImage executable (`chmod +x frag16-server-linux-x64.AppImage`) and run it.

The app doesn't update itself. When a new release is out, its **Updates** drawer (the bell, or the version in the
status bar) offers this system's installer: quit the app and install the new one over it. The server's settings,
engine and admins stay.

No game files? The Docker image downloads them for you.

## Play with Frag16's game client

Frag16's game client plays on every server on [frag16.com's list](https://frag16.com/servers), with Frag16's own HUD,
scoreboard, menus and radar. On its first run it uses Half-Life from your Steam library, or downloads the game files
from Steam (anonymously, about 600 MB), then Frag16's map pack. Pick your profile, press **Next**, and join a server.
On frag16.com, **Play › Play on downloaded client** on any server opens it in the client
(`frag16://<address>:<port>`).

Its installers aren't signed yet either, so the same first-run steps as the desktop app's apply. More in
[the client's docs](https://frag16.com/docs/client/) and [apps/client/README.md](apps/client/README.md).

## Features

- **A real Counter-Strike 1.6 server**: Xash3D FWGS with ReGameDLL, Metamod-P and AMX Mod X, in Docker or on
  Windows, macOS and Linux
- **One control page**: start and stop, change the map live, map rotation, the console and the player list, with a
  phone layout
- **Plugins built in**: Ultimate Sounds, StatsX (`/rank`, `/top15`), vote kick, grenade drops and admins, plus a
  welcome message and `/server` info
- **Game modes**: Zombie Plague, Warcraft 3 Frozen Throne, CSDM (deathmatch) and GunGame, one switch each
- **Bots that make room**: YaPB bots fill the server to the number you choose and leave as people join, from Newbie
  to Godlike
- **Game rules without config files**: friendly fire, round, freeze and buy time, start money, all talk and more,
  applied without a restart
- **Admins without Steam**: owners, admins and moderators by invite code, with an in-game menu (F2) to kick, ban,
  slap, change the map and start votes
- **Play anywhere**: the full game in a browser tab, joined to your server with nothing to install, or Frag16's
  game client on any server frag16.com lists
- **Private, local or listed**: this computer only, your network, or the internet on frag16.com's server list and
  Xash3D's master servers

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
