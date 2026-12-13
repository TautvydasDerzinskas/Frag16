# Project CStrike

One repository for Outpost, the desktop app that hosts Counter-Strike 1.6 servers, and the website that
lists those servers and lets people join them from the browser.

The website and backend list Counter-Strike 1.6 servers hosted with Outpost (`apps/outpost`, the desktop server app)
and lets people join them from the browser. Theme: Retro Panel. Layout: launcher tabs (option A in
`design/layouts.html`). The work Outpost has to do to fit in is tracked in `index-todo.html`.

## Layout

| Path | What it is |
| --- | --- |
| `apps/outpost` | Outpost, the Electron desktop app that runs CS 1.6 dedicated servers with AMX Mod X. Own `package.json` and lockfile; not an npm workspace yet. See `apps/outpost/README.md`. |
| `apps/web` | Next.js 16 site: server list, accounts, and later clans, chat, friends, leaderboards and the game page. Server-rendered for SEO. |
| `apps/gateway` | Fastify service for hosts: registration, host-link WebSocket, round-stats intake. Later also browser realtime and WebRTC signaling. |
| `apps/worker` | Applies round stats in batches, keeps the live server list, does partition and key upkeep. Scale it by running more copies. |
| `packages/protocol` | Zod schemas and constants shared by everything, plus the JSON Schema export for Outpost. |
| `packages/db` | Drizzle schema, migrations, Postgres and Redis clients, Redis key names. |
| `tools/host-sim` | Simulated Outpost hosts for development and load tests. |
| `tools/dev-content`, `tools/dev-bridge` | Development-only file server, game server launcher and WebSocket-to-UDP bridge for the web client. |
| `scripts/setup.ts` | `npm run setup`: everything a fresh clone needs. |
| `design/` | Theme and layout option pages. |

## Clone and run

You need Node 24 or newer, git, Docker (or Postgres 14+ and Redis/Valkey installed locally), and your own
Counter-Strike 1.6 game files. Valve's files are never committed: setup links them from a Steam install it
finds, or from a folder you name. Building AMX Mod X for Outpost needs an Apple Silicon Mac with the Xcode
command line tools and python3.

```sh
git clone https://github.com/TautvydasDerzinskas/project-cstrike.git
cd project-cstrike
docker compose up -d          # Postgres and Valkey; skip if they're installed locally
npm run setup                 # dependencies, .env, game data link, web client build, database migration
npm run setup -- --amxx       # Apple Silicon: also build AMX Mod X for Outpost (a few minutes)
```

With Postgres installed locally instead of Docker, create a database named `outpost_dev` and set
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

### Outpost (desktop server app)

```sh
npm run outpost               # builds and opens the app; first run: Settings tab > Install engine, then pick apps/outpost/server-data
npm run test:outpost
npm run build:amxx --prefix apps/outpost   # rebuild AMX Mod X after changing apps/outpost/native
```

See [apps/outpost/README.md](apps/outpost/README.md) for plugins, game modes and packaging, and for the Docker
image (the same server with a web page, published to GHCR by CI).

### Web client (development)

```sh
npm run dev:content           # http://127.0.0.1:4100  engine, client and the local game folder
npm run dev:server            # a real CS 1.6 server on 127.0.0.1:27115 (a headless Outpost, AMX Mod X included)
npm run dev:bridge            # ws://127.0.0.1:4101  WebSocket to UDP, stands in for the host bridge
```

Then open http://localhost:3000/dev/engine?connect=1 to join that server in the browser.
`AMXX_PLUGINS=war3ft npm run dev:server` adds plugins (catalog IDs from `apps/outpost/src/main/amxx.ts`),
`BOTS=6` adds YaPB bots that fill the server to six players once you join, and `MAP` and `SERVER_PORT` change the
map and port. AMX Mod X is built only for Apple Silicon; on other machines the dev
server starts without plugins. The dev server uses Outpost's own launch code: it copies the engine
from an installed Outpost or downloads it, keeps it in `.cache/dev-server`, and reads game data through `-rodir`.

Checks: `npm run typecheck`, `npm test` and `npm run test:outpost`.

## How data moves

1. An Outpost host registers each server (`PUT /host/v1/servers/{profileId}`) and keeps one WebSocket
   per server open to the gateway (`hello`, then `state` every 10 s).
2. The gateway writes live state to Redis. The worker turns it into one pre-built list every 2 s;
   `GET /api/servers` serves it with a single Redis read. Silent servers drop off after 30 s.
3. After each round, Outpost posts a report (`POST /host/v1/rounds`). The gateway validates it,
   appends it to a Redis Stream and answers `202` straight away, or `503` with `Retry-After` when the
   backlog is too long, so hosts keep reports in their spool instead of anything being dropped.
4. Workers read the stream in batches. Each batch is one Postgres transaction: claim idempotency keys
   (`round_keys`), store the raw reports (daily partitions, kept 14 days), add per-player and per-clan
   totals for all time and for the month. Entries are acknowledged only after commit, so crashes and
   replays never double count.

Accounts use Argon2id passwords and server-side sessions (only a hash of the cookie token is stored).
