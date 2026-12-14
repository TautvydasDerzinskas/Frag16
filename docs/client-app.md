# Frag16 game client

Frag16's game client plays every server listed on [frag16.com](https://frag16.com/servers/), with Frag16's own HUD,
scoreboard, menus and radar. It's a desktop app for Windows, macOS and Linux: free, with no account, and it reaches
each server directly.

<p align="center">
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-client-windows-x64.exe"><img src="assets/readme/download-client-windows.png" width="196" alt="Download Frag16's game client for Windows (x64 installer)"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-client-macos-arm64.dmg"><img src="assets/readme/download-client-macos.png" width="196" alt="Download Frag16's game client for macOS (Apple Silicon)"></a>
  <a href="https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-client-linux-x64.AppImage"><img src="assets/readme/download-client-linux.png" width="196" alt="Download Frag16's game client for Linux (x64 AppImage)"></a>
</p>

Rather not install anything? On [frag16.com's list](https://frag16.com/servers/), **Play › Play on web** plays a server
in the browser.

<table>
  <tr>
    <td width="33%"><a href="../apps/site/src/assets/shots/apps/client-macos.webp"><img src="../apps/site/src/assets/shots/apps/client-macos.webp" width="100%" alt="Who's playing? on macOS: the profiles Ace, Kestrel and Viper, and Add profile"></a><br><sub><b>Who's playing?</b> · macOS</sub></td>
    <td width="33%"><a href="../apps/site/src/assets/shots/apps/client-linux.webp"><img src="../apps/site/src/assets/shots/apps/client-linux.webp" width="100%" alt="Profile settings on Linux: name, spray, crosshair, controls and graphics"></a><br><sub><b>Profile settings</b> · Linux</sub></td>
    <td width="33%"><a href="../apps/site/src/assets/shots/apps/client-windows.webp"><img src="../apps/site/src/assets/shots/apps/client-windows.webp" width="100%" alt="The servers on frag16.com on Windows, by game mode, with their ping"></a><br><sub><b>Servers</b> · Windows</sub></td>
  </tr>
</table>

## Install it

Download it for your system above, from [frag16.com](https://frag16.com/downloads/), or from the
[releases page](https://github.com/TautvydasDerzinskas/Frag16/releases/latest), where it comes with each release of
Frag16 Server. The installers aren't signed, so the first time:

- **Windows** (x64): if SmartScreen stops the installer, choose **More info › Run anyway**.
- **macOS** (Apple Silicon): the app isn't notarized, so right-click it and choose **Open**, or allow it under
  **System Settings › Privacy & Security**.
- **Linux** (x64): make the AppImage executable (`chmod +x frag16-client-linux-x64.AppImage`) and run it.

## The first run: game files

Counter-Strike 1.6 plays with Valve's own files, fetched once for every server.

- **Half-Life in your Steam library?** The client uses it where it is.
- **Otherwise, Download** gets the files from Steam with SteamCMD, signed in anonymously (no Steam account needed),
  about 600 MB, into the client's own folder. A download stopped half way carries on next time. On a Mac with Apple
  silicon, SteamCMD needs Rosetta (`softwareupdate --install-rosetta`); on Linux, 32-bit libraries (`lib32gcc-s1` on
  Debian and Ubuntu).
- **Or Choose folder…** to use a Half-Life folder you already have: the one holding `valve/` and `cstrike/`.

Then it fetches Frag16's map pack, about 106 MB. You need about 1.5 GB free in all.

## Who's playing?

Each player on the computer has a profile: a name, an avatar, a spray, a crosshair, mouse and graphics settings, and
an admin password for servers whose host made them an admin. Pick yours and press **Next**, or <kbd>Enter</kbd>. The
pencil edits a profile, and **Add profile** makes another.

## Servers

The list is frag16.com's, with each server's ping and players asked from the server itself. Search by name, map or
mode, or pick a mode. The pin keeps a server at the top, even when frag16.com no longer lists it. Pick a server and
press **Join**, or <kbd>Enter</kbd>. Before each join the client fetches the server's own files (its sounds, models
and maps), so the game loads everything from your computer. The game opens in full screen, and **Leave server** in
its Esc menu brings the list back.

## Open a server from frag16.com

On [frag16.com's list](https://frag16.com/servers/), **Play › Play on downloaded client** opens a `frag16://` link with
the server's address and port, `frag16://203.0.113.7:27015` for example. Your browser may ask first whether to open
Frag16. The client opens on **Who's playing?** with the server named, and **Next** joins it. A link that comes during a
match asks before it leaves the match.

On Linux the system opens `frag16://` links with the client once the AppImage is part of your desktop's apps, for
example through AppImageLauncher.

## Updates

The client checks GitHub for a new release when it starts and every 6 hours, never during a match. When a release
changes the game, the version in the launcher's top right turns amber ("0.24.0 is out · Update") and opens
**Updates**: the installer for this computer, how to install it over this one, and what's new. Up to date, it reads
"Up to date" and can check again; offline, "Couldn't check". The client doesn't update itself; your profiles and game
files stay when you install the new one.

## Where it keeps its files

The game files, the map pack and each server's own files are in the client's folder: `~/Library/Application
Support/Frag16` on macOS, `%APPDATA%\Frag16` on Windows and `~/.config/Frag16` on Linux. Deleting the folder removes
them, and your profiles with them.

## More

- [Features](FEATURES.md#frag16s-game-client): what the client and Frag16's HUD do.
- [frag16.com's docs](https://frag16.com/docs/client/): the same guide on the site, and how to join a server.
- [apps/client/README.md](../apps/client/README.md): how it works, in detail.
