# Frag16 game client

A desktop app (Electron) for playing on the servers in frag16.com's list. It runs Frag16's WebAssembly engine with the
web app's game screen (`apps/web` `components/game`), every Frag16 overlay included. The game's datagrams go straight
to the server over UDP from the main process, with no WebSocket bridge, so it joins any server in the list across the
internet.

## Download

From the [latest release](https://github.com/TautvydasDerzinskas/Frag16/releases/latest), with Frag16 Server:

| System | Installer |
|---|---|
| Windows (x64) | [frag16-client-windows-x64.exe](https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-client-windows-x64.exe) |
| macOS (Apple Silicon) | [frag16-client-macos-arm64.dmg](https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-client-macos-arm64.dmg) |
| Linux (x64) | [frag16-client-linux-x64.AppImage](https://github.com/TautvydasDerzinskas/Frag16/releases/latest/download/frag16-client-linux-x64.AppImage) |

The installers aren't signed yet: on macOS right-click the app and choose **Open** the first time, on Windows choose
**More info › Run anyway** if SmartScreen stops the installer, and on Linux make the AppImage executable. CI builds
them for every release of Frag16 Server, under the same version (`.github/workflows/ci.yml`, the `client` job).

## What it does

- **Game files.** On the first run it uses Half-Life from Steam where it's installed: Steam's own folders and every
  library they list, read where they are. A folder the player chose comes first. Without either, it downloads
  SteamCMD from Valve, and with it the Half-Life dedicated server's files (app 90 with Counter-Strike, signed in
  anonymously), into its own folder, about 600 MB. Then it fetches Frag16's map pack, the release Frag16 Server pins.
  See `src/main/game-files.ts`.
- **Servers.** frag16.com's list (`GET /api/servers`), fetched at most every 30 seconds, with each server's ping and
  players asked over UDP (A2S_INFO, A2S_PLAYER), as a game's server browser does.
- **Joining.** Before a join it fetches the server's own files (sounds, models, maps of its plugins) from a Frag16
  Server's game port (`GET /frag16/files`), checked by SHA-256. The game then reads every file from this computer
  through `app://frag16/content/<server>/`, so nothing downloads while it loads. What the engine still asks the server
  for as it joins (Valve's own sounds and models a plugin precaches, mostly) the game page answers from this computer
  too (`apps/web/lib/game/engine/downloads.ts`). The game opens in full screen, Esc kept for the game; leaving it brings the
  launcher back in its window. The client keeps the display awake during a match (`src/main/awake.ts`) and asks
  Chromium to use the faster GPU on machines with two (`src/main/chromium.ts`).
- **frag16:// links.** frag16.com's **Play with client** opens `frag16://<address>:<port>`. The link opens the app on
  that server; the player still presses Join.
- **Profiles.** The player profiles the play page has, kept in the app: each holds its name, spray, crosshair, mouse,
  graphics and admin password. **Who's playing?** shows them as tiles: pick yours, then Next. A new profile opens in
  its settings, to set it up before it plays.
- **Pins.** A server's pin keeps it at the top of the list, even when frag16.com no longer lists it.

## Layout

| Path | What |
|---|---|
| `src/main` | The main process: game files, the server list and probes, a join's files and content, UDP links, `app://`, the update check |
| `src/preload` | The sandboxed preload: `window.frag16` (`src/shared/api.ts`) |
| `src/renderer` | The pages: the launcher (`index.html`) and the game page (`game.html`) |
| `scripts/build.ts` | Bundles everything into `dist/`, with the engine, the client build and the map pictures |

The main process reads some of Frag16 Server's own modules directly (SteamCMD, the map pack, A2S parsing), as
`apps/play` does.

## Working on it

Install the repo's packages first (`npm ci` at the root), then this app's own (it has its own lockfile):

```sh
npm ci --prefix apps/client
npm start --prefix apps/client     # builds dist/ and opens the app
npm run typecheck --prefix apps/client
npx vitest run apps/client          # its tests, from the root
npm run dist --prefix apps/client   # an installer for this system, in release/
```

In a checkout the app doesn't register itself for frag16:// links, which would open Electron itself. Set
`FRAG16_LINKS=1` while working on links.

Its files go in Electron's userData folder (on macOS `~/Library/Application Support/Frag16`): `game/` and
`steamcmd/` (when Steam's Half-Life isn't used), `map-pack/`, `servers/<ip>_<port>/` and `client.json`.

The app's icon, `build/icon.png`, is `build/icon.svg` rendered at 1024 pixels: the Frag16 mark on a gold tile, where
Frag16 Server's is olive.
