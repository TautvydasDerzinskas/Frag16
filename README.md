# Project CStrike

One repository for Frag16 Server, the desktop app that hosts Counter-Strike 1.6 servers, and the website that
lists those servers and lets people join them from the browser.

The website and backend list Counter-Strike 1.6 servers hosted with Frag16 Server (`apps/server`, the desktop server app)
and lets people join them from the browser. Theme: Retro Panel. Layout: launcher tabs (option A in
`design/layouts.html`). The work Frag16 Server has to do to fit in is tracked in `index-todo.html`.

## Host a server with Docker

Frag16 Server's Docker image runs a Counter-Strike 1.6 server (Xash3D FWGS with AMX Mod X, its plugins and YaPB bots), a
web page to control it and a page to play on it from the browser, in one container. It's free, needs no account, and
works offline.

**You need** an x64 (amd64) machine running Docker, about 2 GB of free disk, and a few minutes. Linux is the
supported host: a home server or a small VPS is plenty. Docker Desktop on Windows and Intel Macs also runs it; Apple
Silicon Macs can only emulate it and aren't supported.

1. **Start it:**

   ```sh
   docker run -d --name frag16-server --restart unless-stopped \
     -p 8080:8080 -p 27015:27015/udp -v frag16-server:/data \
     ghcr.io/tautvydasderzinskas/frag16-server:latest
   ```

   Or with Docker Compose, in a `compose.yaml`, then `docker compose up -d`:

   ```yaml
   services:
     outpost:
       image: ghcr.io/tautvydasderzinskas/frag16-server:latest
       container_name: outpost
       restart: unless-stopped
       ports:
         - "8080:8080"       # the control page; it has no sign-in yet, so keep it private
         - "27015:27015/udp" # the game server
       volumes:
         - outpost:/data
   volumes:
     outpost:
   ```

2. **Open the page** at `http://<the machine's address>:8080/`. On the first run it offers to download the game
   data from Steam (anonymously, about 800 MB) into the `outpost` volume. If you already have the game files, mount
   the folder holding `valve/` and `cstrike/` at `/data/game` instead (`-v /path/to/Half-Life:/data/game:ro`).
3. **Start the server** from the page: pick a map, a game mode, plugins and bots, then press Start.
4. **Let players in.** On your own network they can join straight away. For players on the internet, allow UDP
   port 27015 through the machine's firewall and forward it at your router. The server is listed on Xash3D's
   master servers unless you set `-e FRAG16_LISTED=0`. Players join with a Xash3D FWGS client: Steam's
   Counter-Strike 1.6 can't join Xash3D servers.
5. **Play from the browser.** While the server is online, **Play** in the page's header opens the game in a new tab
   (`http://<the machine's address>:8080/play/`) and joins your server, with nothing to install. The first join
   downloads about 150 MB of game files from the container. The browser keeps them for the next time only when the
   page is on `localhost` (such as through the SSH tunnel below) or HTTPS; over plain HTTP on another address it
   downloads them again on each join.

**Keep the page private.** Anyone who can open port 8080 can start, stop and reconfigure the server and type
console commands, and play on it from the browser. Publish it only to a network you trust, or bind it to the machine
(`-p 127.0.0.1:8080:8080`) and reach it through an SSH tunnel (`ssh -L 8080:localhost:8080 you@server`).

**Updating:** `docker compose pull && docker compose up -d`, or `docker pull` the image and run the `docker run`
line again after `docker rm -f outpost`. Settings, the engine and the game data stay in the `outpost` volume; back
up that volume to keep them. `latest` is always the newest release; each release is also tagged with its version
(`:0.6.0`) and its minor line (`:0.6`, which takes that line's fixes), to stay on one.

More settings (other ports, downloading game data without opening the page) are in
[apps/server/README.md](apps/server/README.md#docker). Prefer a desktop app? Frag16 Server for Windows, macOS (Apple
Silicon) and Linux is on the [releases page](https://github.com/TautvydasDerzinskas/Frag16/releases).

## Layout

| Path | What it is |
| --- | --- |
| `apps/server` | Frag16 Server, the Electron desktop app that runs CS 1.6 dedicated servers with AMX Mod X. Own `package.json` and lockfile; not an npm workspace yet. See `apps/server/README.md`. |
| `apps/web` | Next.js 16 site: server list, accounts, and later clans, chat, friends, leaderboards and the game page. Server-rendered for SEO. |
| `apps/play` | The play page Frag16 Server's Docker image serves at `/play/`: the web client's game screen joining the image's server, and its server side (content and the WebSocket bridge). |
| `apps/gateway` | Fastify service for hosts: registration, host-link WebSocket, round-stats intake. Later also browser realtime and WebRTC signaling. |
| `apps/worker` | Applies round stats in batches, keeps the live server list, does partition and key upkeep. Scale it by running more copies. |
| `packages/protocol` | Zod schemas and constants shared by everything, plus the JSON Schema export for Frag16 Server. |
| `packages/db` | Drizzle schema, migrations, Postgres and Redis clients, Redis key names. |
| `tools/host-sim` | Simulated Frag16 Server hosts for development and load tests. |
| `tools/dev-content`, `tools/dev-bridge` | Development-only file server, game server launcher and WebSocket-to-UDP bridge for the web client. |
| `scripts/setup.ts` | `npm run setup`: everything a fresh clone needs. |
| `design/` | Theme and layout option pages. |

## Clone and run

You need Node 24 or newer, git, Docker (or Postgres 14+ and Redis/Valkey installed locally), and your own
Counter-Strike 1.6 game files. Valve's files are never committed: setup links them from a Steam install it
finds, or from a folder you name. Building AMX Mod X for Frag16 Server needs an Apple Silicon Mac with the Xcode
command line tools and python3.

```sh
git clone https://github.com/TautvydasDerzinskas/Frag16.git
cd Frag16
docker compose up -d          # Postgres and Valkey; skip if they're installed locally
npm run setup                 # dependencies, .env, game data link, web client build, database migration
npm run setup -- --amxx       # Apple Silicon: also build AMX Mod X for Frag16 Server (a few minutes)
```

With Postgres installed locally instead of Docker, create a database named `frag16_dev` and set
`DATABASE_URL` in `.env` to your own role before running setup. `npm run setup -- --game-data "/path/to/Half-Life"`
points it at game files outside Steam (the folder holding
`valve/` and `cstrike/`). Setup is safe to run again after pulling changes.

### Web platform

```sh
npm run dev:gateway           # http://localhost:4000  (host API)
npm run dev:worker
npm run dev:web               # http://localhost:3000
npm run sim                   # 24 fake servers with heartbeats and a round every ~20 s
```

`npm run sim -- --round-every 0` keeps the list live without writing stats.
`npm run sim -- --load --duration 10` floods round reports, waits for the worker, and checks the
totals in Postgres against what it sent (with deliberate duplicates). Each report is about 4 KB in
Postgres, so keep load runs short on a small disk.

### Frag16 Server (desktop server app)

```sh
npm run server               # builds and opens the app; first run: Settings tab > Install engine, then pick apps/server/server-data
npm run test:server
npm run build:amxx --prefix apps/server   # rebuild AMX Mod X after changing apps/server/native
```

See [apps/server/README.md](apps/server/README.md) for plugins, game modes and packaging, and for the Docker
image (the same server with a web page, published to GHCR by CI).

### Web client (development)

```sh
npm run dev:content           # http://127.0.0.1:4100  engine, client and the local game folder
npm run dev:server            # a real CS 1.6 server on 127.0.0.1:27115 (a headless Frag16 Server, AMX Mod X included)
npm run dev:bridge            # ws://127.0.0.1:4101  WebSocket to UDP, stands in for the host bridge
```

Then open http://localhost:3000/dev/engine?connect=1 to join that server in the browser.
`AMXX_PLUGINS=war3ft npm run dev:server` adds plugins (catalog IDs from `apps/server/src/main/amxx.ts`),
`BOTS=6` adds YaPB bots that fill the server to six players once you join, and `MAP` and `SERVER_PORT` change the
map and port. AMX Mod X is built only for Apple Silicon; on other machines the dev
server starts without plugins. The dev server uses Frag16 Server's own launch code: it copies the engine
from an installed Frag16 Server or downloads it, keeps it in `.cache/dev-server`, and reads game data through `-rodir`.

Checks: `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` and `npm run test:server`. A
pre-commit hook (husky and lint-staged, installed by `npm install`) lints the staged code and formats the staged files;
`npm run lint:fix` and `npm run format` do the whole repo.

### Releases

Frag16 Server's version comes from the commits on `main` (semantic-release, `.releaserc.json`), and only from those that
change what Frag16 Server ships: `apps/server`, the play page (`apps/play`) and the browser client it builds from
(`apps/web/lib/game`, `apps/web/components/game`, the web app's icons and global styles), `packages/content`,
`packages/protocol`, `packages/theme`, the engine action and the licence (`SHIPPED` in
`scripts/server-release.ts`). A `feat` makes a minor
release, a `fix` or `perf` a patch, a breaking change (`feat!:` or `BREAKING CHANGE:`) a major one. After every check
on main passes, CI tags the version, builds the desktop apps for macOS (Apple Silicon), Windows and Linux on a draft
GitHub release, publishes the Docker image under the same version and as `latest`, then publishes the release.
Commits that make no release publish no image, so `latest` stays on the newest release. The
site and its services aren't versioned yet. A manual CI run with **desktop** ticked builds the apps from any branch
without releasing them.

## How data moves

1. A Frag16 Server host registers each server (`PUT /host/v1/servers/{profileId}`) and keeps one WebSocket
   per server open to the gateway (`hello`, then `state` every 10 s).
2. The gateway writes live state to Redis. The worker turns it into one pre-built list every 2 s;
   `GET /api/servers` serves it with a single Redis read. Silent servers drop off after 30 s.
3. After each round, Frag16 Server posts a report (`POST /host/v1/rounds`). The gateway validates it,
   appends it to a Redis Stream and answers `202` straight away, or `503` with `Retry-After` when the
   backlog is too long, so hosts keep reports in their spool instead of anything being dropped.
4. Workers read the stream in batches. Each batch is one Postgres transaction: claim idempotency keys
   (`round_keys`), store the raw reports (daily partitions, kept 14 days), add per-player and per-clan
   totals for all time and for the month. Entries are acknowledged only after commit, so crashes and
   replays never double count.

Accounts use Argon2id passwords and server-side sessions (only a hash of the cookie token is stored).

## Licence

Proprietary: all rights reserved (see [LICENSE](LICENSE)). You may run the official Frag16 Server releases to host
servers; you may not copy, change, reuse or redistribute the code.
