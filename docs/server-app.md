# Frag16 Server app

Frag16 Self-hosted Server as a desktop app for Windows, macOS and Linux: a real Counter-Strike 1.6 server on the
computer it's installed on, with the same controls as the Docker image's control page. Close its window and it keeps
hosting from the menu bar or the system tray. It's free and needs no account.

<p align="center">
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-server-windows-x64.exe"><img src="assets/readme/download-windows.png" width="196" alt="Download Frag16 Server for Windows (x64 installer)"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-server-macos-arm64.dmg"><img src="assets/readme/download-macos.png" width="196" alt="Download Frag16 Server for macOS (Apple Silicon)"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-server-linux-x64.AppImage"><img src="assets/readme/download-linux.png" width="196" alt="Download Frag16 Server for Linux (x64 AppImage)"></a>
</p>

The desktop app runs one server and accepts browser players. To run several servers (up to 8) or keep a server
running on a home server or VPS, [host with Docker](../README.md#host-with-docker).

<table>
  <tr>
    <td width="33%"><a href="../apps/site/src/assets/shots/apps/server-windows.webp"><img src="../apps/site/src/assets/shots/apps/server-windows.webp" width="100%" alt="Frag16 Server on Windows, online on de_dust2 with 12 bots: uptime, next map and the console"></a><br><sub><b>Server</b> · Windows</sub></td>
    <td width="33%"><a href="../apps/site/src/assets/shots/apps/server-macos.webp"><img src="../apps/site/src/assets/shots/apps/server-macos.webp" width="100%" alt="Frag16 Server's plugins on macOS: Ultimate Sounds, StatsX, vote kick and the game modes"></a><br><sub><b>Plugins</b> · macOS</sub></td>
    <td width="33%"><a href="../apps/site/src/assets/shots/apps/server-linux.webp"><img src="../apps/site/src/assets/shots/apps/server-linux.webp" width="100%" alt="Frag16 Server's bots on Linux: filling the server to 12, their skill and team"></a><br><sub><b>Bots</b> · Linux</sub></td>
  </tr>
</table>

## Install it

Download it for your system above, from [frag16.com](https://frag16.com/downloads/), or from the
[releases page](https://github.com/TautvydasDerzinskas/Frag16/releases/latest). The installers aren't signed, so
the first time:

- **Windows** (x64): if SmartScreen stops the installer, choose **More info › Run anyway**.
- **macOS** (Apple Silicon): the app isn't notarized, so right-click it and choose **Open**, or allow it under
  **System Settings › Privacy & Security**.
- **Linux** (x64): make the AppImage executable (`chmod +x frag16-server-linux-x64.AppImage`) and run it.

## The first run

1. The set-up window opens by itself. **Install** downloads [Xash3D FWGS](https://github.com/FWGS/xash3d-fwgs) and
   [CS16Client](https://github.com/FWGS/cs16-client) from GitHub, checks each download's SHA-256, and keeps them for
   every start after.
2. **Browse** to your Counter-Strike 1.6 game files: the folder holding `valve/` and `cstrike/`, from a copy you own.
   The server only reads it. No game files? The [Docker image](../README.md#host-with-docker) downloads them from
   Steam for you, with no account.
3. **Open Frag16 Server**, then **Start**. The first server runs `de_dust2` with 22 slots on UDP port 27015, and
   shows **Online** once it answers. Click its address to copy it.

## Host

The window shows the server over its game mode's picture: the map, players, uptime and the next map. The dock opens its
sections: **Players**, **Console**, **Maps** (the rotation), **Rules**, **Bots**, **Plugins** (a switch for each plugin
and game mode), **Admins** and **General**. **Change mode** switches to another game mode. The [features](FEATURES.md) cover what each one does.

- The map changes live for everyone; the startup map, players, network and port change while the server is stopped.
- Game rules and bots apply without a restart. Plugins and game modes apply at the next start.
- To make yourself the owner, open **Admins**, choose **Owner** and **Create invite code**, then type
  `/admin` and the code in the game's chat within 10 minutes. Admins open their menu with <kbd>F2</kbd>.

## Who can join

**General › Who can join** decides it:

- **This computer only**: players on this computer.
- **Local network (LAN)**: players on your network, at this computer's local address. Use it on a network you trust.
- **Internet, listed publicly**: anyone. While it's online the server is on
  [frag16.com's server list](https://frag16.com/servers/) and in Xash3D's internet server list, once frag16.com can
  reach it. Forward UDP 27015 (or your chosen game port) and **TCP and UDP 27023** to this computer and
  allow it through the computer's firewall. The line under the address says whether it's listed, or what to fix.

Players on frag16.com press **Play** on your server to play it in their browser or in
[Frag16's game client](client-app.md). With another [Xash3D FWGS client](https://github.com/FWGS/cs16-client#installation),
they type `connect <address>:27015` in its console: `127.0.0.1` on this computer, its local address on your network,
or your public address from the internet.

## In the background

Close or minimize the window and Frag16 Server moves to the **menu bar** on macOS or the **system tray** on Windows
and Linux. The server, the map rotation and the status checks keep running. Its icon's menu shows the map and players,
starts and stops hosting, copies the address and brings the window back. **Quit Frag16 Server** stops the server and
closes the app. On a Linux desktop without status icons, open the app again to bring its window back.

## Updates

The app checks GitHub for a new release when it starts and every 6 hours. The bell in the header lights up for a new
release, and opens **Updates**: whether a newer release is out, its
installer for this system, and what each release brought.

The app doesn't update itself. Quit it, which stops the server, and install the new one over it: on macOS drag it into
Applications (right-click › **Open** the first time again), on Windows run the installer, on Linux put the new
AppImage in place of the old one and make it executable. The server's settings, engine and admins stay.

Some releases come with a newer Xash3D engine, with its security fixes. The app then says an engine update is ready: stop
the server and choose **App settings › Game files › Update engine**. Settings, admins, plugins and rankings stay.

## More

- [Features](FEATURES.md): everything Frag16 Server does.
- [frag16.com's docs](https://frag16.com/docs/): plugins and game modes, bots and rules, admins, and getting listed.
- [apps/server/README.md](../apps/server/README.md): how it works, in detail.
