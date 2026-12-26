# Developing Frag16

One repository for Frag16 Self-hosted Server (`apps/server`: the desktop app and the Docker image that host
Counter-Strike 1.6 servers) and the Frag16 website, which lists those servers and lets people join them from the
browser. Theme: Retro Panel; Frag16 Server has its own glass look (`design/server-glass.html`). The work the server app has
to do to fit in is tracked in `index-todo.html`. Rules for changing the code are in [AGENTS.md](../AGENTS.md).

## Layout

| Path | What it is |
| --- | --- |
| `apps/server` | Frag16 Self-hosted Server: the Electron desktop app that runs CS 1.6 dedicated servers with AMX Mod X, and the Docker image with its web page. Own `package.json` and lockfile; not an npm workspace yet. See [apps/server/README.md](../apps/server/README.md). |
| `apps/client` | Frag16's game client: an Electron app that plays on frag16.com's servers with the web client's game screen, over UDP from its main process, and opens `frag16://` links. Own `package.json` and lockfile. See [apps/client/README.md](../apps/client/README.md). |
| `apps/web` | The browser game client (`components/game`, `lib/game`), which the play page builds, and its development pages on Next.js 16. |
| `apps/play` | The play page the Docker image serves at `/play/`: the web client's game screen joining the image's server, and its server side (content and WebTransport access). |
| `apps/browser-client` | The site’s `/play/` page and engine build. The browser connects directly to the selected game host. |
| `apps/registry` | frag16.com's server list: a Cloudflare Worker with D1 that listed servers register with, and that checks them every few minutes. It serves the site too. |
| `apps/site` | frag16.com's pages: an Astro site built to static files (Home, Servers, Host a server, Docs). |
| `packages/protocol` | Zod schemas and constants shared by everything: the registry's routes and payloads, the content manifest, player names. |
| `packages/theme` | The Retro Panel theme in SCSS (tokens, mixins, primitives, the app shell), and the festive logo (`src/festive`): the days, their drawings and the card, shared by Frag16 Server and the site. |
| `tools/dev-content`, `tools/dev-bridge` | Development-only file server, game server launcher and WebTransport-to-UDP bridge for the web client. |
| `tools/map-pictures` | Renders the maps' pictures for the server list, the loading screen and the radar from a game folder (below). |
| `tools/readme-art` | Makes the README's slideshows, thumbnails and cards from the site's screenshots (below). |
| `scripts/setup.ts` | `npm run setup`: everything a fresh clone needs. |
| `design/` | Theme, layout and logo option pages. |
| `docs/` | The README's pages (features, the desktop apps, Docker's guides), design notes, and the README's images in `docs/assets/readme`. |

## Clone and run

You need Node 24 or newer, git and your own Counter-Strike 1.6 game files. Valve's files are never committed: setup links them from a Steam install it
finds, or from a folder you name. Building AMX Mod X for the server app needs an Apple Silicon Mac with the Xcode
command line tools and python3.

```sh
git clone https://github.com/TautvydasDerzinskas/Frag16.git
cd Frag16
npm run setup                 # dependencies, .env, game data link, web client build
npm run setup -- --amxx       # Apple Silicon: also build AMX Mod X for the server app (a few minutes)
```

`npm run setup -- --game-data "/path/to/Half-Life"` points it at game files outside Steam (the folder holding `valve/` and `cstrike/`). Setup is safe to run again
after pulling changes.

### Frag16 Self-hosted Server

```sh
npm run server               # builds and opens the app; first run: Install, then Browse to apps/server/server-data
npm run test:server
npm run build:amxx --prefix apps/server   # rebuild AMX Mod X after changing apps/server/native
```

See [apps/server/README.md](../apps/server/README.md) for plugins, game modes and packaging, and for the Docker
image (the same server with a web page, published to GHCR by CI).

#### Placing advertisements

The advertisement plugin hangs its picture at the spots in `apps/server/native/adverts/spots.ini`. You place them in the
game with a development-only editor (`frag16_advert_editor.sma`), which is never in the plugin catalog: it loads only
when the server starts with `FRAG16_ADVERT_EDITOR=1`, and then it also turns the advertisement plugin on.

1. Build AMX Mod X (`npm run build:amxx --prefix apps/server`) and start the dev server with the flag:
   `FRAG16_ADVERT_EDITOR=1 npm run dev:server` (pick the map with `MAP=de_dust2`).
2. Join it from the web client (http://localhost:3000/dev/play) as an admin. Give yourself the admin role from the
   server console (`oa_grant`, or an invite code); moderators can't use the editor.
3. Say `/ad` (or type `frag16_ad` in the console) to open the menu:
   - **Place on the wall I look at** puts a 2:1 frame (256 x 128 units) on the wall in your sights, facing out of it.
   - **Pick the spot I look at** chooses the frame to edit; the new one is picked at once, and pulses.
   - **Move the picked spot** nudges it 8 units left, right, up or down, as you see it from the front.
   - **Resize the picked spot** changes it 16 units at a time, or shapes it 2:1, 4:3 or 1:1 at its width.
   - **Delete the spot I look at**, **Undo** (the last 12 changes) and **List the spots** (in the console).
4. Every change is saved at once to `<engine folder>/cstrike/addons/amxmodx/data/frag16_advert_spots.ini`, a section per
   map, so spots survive map changes and restarts. A map that has no section there is filled in from `spots.ini` when the
   server starts; a map whose spots you all deleted stays empty.
5. Merge the saved spots into the repo and commit `spots.ini`:
   `npm run adverts:import -w apps/server -- .cache/dev-server/engine`. It replaces the repo's spots for every map the
   editor saved, sorts them, prints the spots per map and lists the maps that still have none.

The merge is `mergeSpots` in `apps/server/src/main/advert.ts`, which takes parsed spots, so a converter for spots from
another source can use it unchanged. Without the flag nothing is installed and nothing is deleted: the editor stays
ready for maps added later.

### Web client

```sh
npm run dev:content           # http://127.0.0.1:4100  engine, client and the local game folder
npm run dev:server            # a real CS 1.6 server on 127.0.0.1:27115 (a headless server app, AMX Mod X included)
npm run dev:bridge            # http://127.0.0.1:4101  local tickets and WebTransport on UDP 4101
npm run dev:web               # http://localhost:3000  the web client's development pages
```

Then open http://localhost:3000/dev/play to join that server in the browser; http://localhost:3000 lists the other
development pages.
`AMXX_PLUGINS=war3ft npm run dev:server` adds plugins (catalog IDs from `apps/server/src/games/cs16/amxx.ts`),
`BOTS=6` adds YaPB bots that fill the server to six players once you join, and `MAP` and `SERVER_PORT` change the
map and port. AMX Mod X is built only for Apple Silicon; on other machines the dev server starts without plugins.
The dev server uses the server app's own launch code: it copies the engine from an installed server app or
downloads it, keeps it in `.cache/dev-server`, and reads game data through `-rodir`.

The [WebTransport experiment](../tools/dev-bridge/webtransport/README.md) runs a separate local browser test
against that game or a temporary Linux container. It checks file downloads, certificate fingerprints and gameplay.

### Checks

`npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` and `npm run test:server`. A pre-commit hook
(husky and lint-staged, installed by `npm install`) lints the staged code and formats the staged files;
`npm run lint:fix` and `npm run format` do the whole repo.

## Releases

The server app's version comes from the commits on `main` (semantic-release, `.releaserc.json`), and only from those
that change what it ships: `apps/server`, the play page (`apps/play`) and the browser client it builds from
(`apps/web/lib/game`, `apps/web/components/game`, the web app's icons and global styles, and the stock maps'
pictures in `apps/site/public/maps`), `packages/content`,
`packages/protocol`, `packages/theme`, the engine action and the licence, and Frag16's game client (`apps/client`,
with the site's list helpers it shares, `apps/site/src/lib/servers.ts`) (`SHIPPED` in `scripts/server-release.ts`). A `feat` makes a minor release, a `fix` or `perf` a patch, a breaking change
(`feat!:` or `BREAKING CHANGE:`) a major one. After every check on main passes, CI tags the version, builds the
desktop apps for macOS (Apple Silicon), Windows and Linux on a draft GitHub release, adds the game client's
installers for the same three systems (`frag16-client-windows-x64.exe`, `frag16-client-macos-arm64.dmg`,
`frag16-client-linux-x64.AppImage`), publishes the Docker image under the same version and as `latest`, then
publishes the release. Commits that make no release publish no image,
so `latest` stays on the newest release. The installers keep the same file names on every release
(`frag16-server-windows-x64.exe` and so on), so the README's `releases/latest/download/` links always fetch the
newest. Both desktop apps' version checks read the published releases from GitHub's API and show their notes in an
Updates drawer (`apps/server/src/main/updates.ts`, `apps/client/src/main/updates.ts`, both on
`packages/protocol/src/githubReleases.ts`), so a release's notes are what hosts and players read there: the subjects of
its `feat`, `fix`, `perf` and `revert` commits and its breaking changes, as semantic-release writes them. The game
client shows only the notes scoped to the game (`client`, `game`, `web`, `content`, `protocol`, `theme`, `maps`, or
none), and skips a release that has none. Renaming a release on GitHub gives it a headline there. The site and its services aren't versioned yet. A manual CI run with
**desktop** ticked builds the apps and the game client from any branch without releasing them.

## The server list

frag16.com's server list is a Cloudflare Worker (`apps/registry`) with a D1 database; its routes and payloads are in
`packages/protocol/src/registry.ts`.

1. A listed server (General > Who can join > **Internet, listed publicly**, or the Docker image unless
   `FRAG16_LISTED=0`) shares a TCP listener on port 27023 that answers
   `GET /servers/<gamePort>/frag16/status?nonce=…` with its name, map, players, game mode and the nonce. Then it sends
   `POST /api/servers` with its game and services ports and WebTransport fingerprints. Workers can't send UDP, so this TCP reply stands in for the game's own query.
   The mode ids (`GAME_MODES`: `classic`, `zombie`, `war3`, `csdm`, `gungame`) are what released servers send, so
   they're never renamed and a new one is appended; a missing or unknown mode is listed as `unknown` rather than
   refused.
2. The Worker takes the address from `CF-Connecting-IP` (IPv4 only, no private ranges, at most 8 servers per
   address), checks the status reply, and answers `201` with an id and a token, or `422` with what to fix, which the
   app shows under its address. The app registers again every 30 minutes and on each start.
3. A cron trigger checks every server once every 3 minutes, 40 per run, 5 at a time. After two failed checks a
   server drops off `GET /api/servers` (cached for 30 seconds); after an hour without an answer it's forgotten.
4. When the server stops, the app sends `DELETE /api/servers/{id}` with its token.

`FRAG16_REGISTRY` points the app at another list (`0` turns it off); tests always set it to `0`. To try it locally,
run the Worker in workerd and let it check private addresses:

```sh
cd apps/registry
npx wrangler d1 migrations apply frag16 --local
npm run dev -- --var ALLOW_PRIVATE:1                     # builds the site, then http://127.0.0.1:8787
curl "http://127.0.0.1:8787/__scheduled?cron=*+*+*+*+*"   # runs the checks once
```

Then start the server app with `FRAG16_REGISTRY=http://127.0.0.1:8787/api/servers`.

CI deploys it: each run on main, once the checks pass, applies new migrations to the D1 database, then builds the
site and deploys it with the Worker (the `site` job in `.github/workflows/ci.yml`). The old Worker serves until the
deploy, so a migration may only add tables and columns. The job needs two repository settings:

- the secret `CLOUDFLARE_API_TOKEN`: a Cloudflare API token from the "Edit Cloudflare Workers" template, with
  Account > D1 > Edit added, limited to the account and the frag16.com zone;
- the variable `CLOUDFLARE_ACCOUNT_ID`: that account's id.

To deploy by hand, log in with `npx wrangler login` to the Cloudflare account that holds frag16.com; its database id
and route are in `apps/registry/wrangler.jsonc`. Run `npm run migrate -w @frag16/registry` when there's a new
migration, then `npm run deploy -w @frag16/registry`, which builds the site first. It all fits Cloudflare's free plan, up to
about 100 listed servers: each check writes two rows (the row and its index) against D1's 100,000 a day, and a run
checks 40 servers a minute.

## The site

frag16.com's pages are an Astro site (`apps/site`) in the Retro Panel theme (`design/frag16-site.html`, option A):
Home, Servers, Host a server, and Docs, whose pages are Markdown files in `apps/site/src/content/docs`. It builds to
static files that the registry Worker serves as assets, so only `/api/*` runs the Worker and the pages cost nothing.
The servers page loads `/api/servers` in the browser and builds its rows with `textContent`, since every field comes
from a host. It filters by mode and sorts in the page (`design/server-list-modes.html`, option A), from the one cached
list, and keeps the mode and the sort in its address (`?mode=zombie&sort=map&dir=desc`, defaults left out). Each row
has a 48 × 30 map thumbnail: a picture listed in the manifest in `packages/protocol/src/maps.ts` (served from
`public/maps/`, loaded lazily), or the map's name tile for any other map, or when a picture fails to load. The game's
loading screen reads the same manifest for its full-bleed picture, so each map's entry names a file at both sizes,
`thumb` (96 × 60) and `backdrop` (1280 × 800), and each app passes the folder it serves them from: the site its
`public/maps/`, the play page the `maps/` folder its build copies them into.

`npm run dev -w @frag16/site` serves it at http://localhost:4321 with live reload, and passes `/api` to the Worker on
port 8787 when that runs (above). The list's logic is in `src/lib/servers.ts`, tested with the rest. The type check
covers the site's TypeScript but not its `.astro` files (`astro check` can't load its compiler in this workspace), so
CI builds the site too. The build puts the web play page in `dist/play` as well (`apps/browser-client`). See the
[web play setup](../apps/browser-client/README.md) for the Worker migration and certificate flow. The first build fetches the client’s
pinned files into `.cache/vendor`.

## Map pictures

The 25 stock maps' pictures in `apps/site/public/maps` are our own renders of the stock maps, made by
`tools/map-pictures` from the host's licensed game data. The owner decided to publish them. The tool needs only Node:
it reads each map's BSP and textures (from the map itself and the WADs it names) and draws it on the CPU from above,
at 35° and turned in 15° steps to fill the 16:10 frame best, with the map's own lightmaps, leaving out triggers,
tool textures and the mapper credits. It writes each map's `thumb` (96 × 60, the whole map) and `backdrop`
(1280 × 800, filled to the edges) as baseline JPEGs with its own encoder. It reads game data in place and never copies
it.

```sh
npm run map-pictures -- "/path/to/Half-Life"                  # the folder holding valve/ and cstrike/; writes all 25
npm run map-pictures -- "/path/to/Half-Life" --map de_dust2   # one map (repeat --map for more)
npm run map-pictures -- "/path/to/Half-Life" --out /tmp/maps  # somewhere else
```

The maps it draws are `STOCK_MAPS` in `packages/protocol/src/maps.ts`; the look (angle, sizes, JPEG quality) is
`LOOK` in `tools/map-pictures/src/pictures.ts`. All 25 take about a minute and come to about 2.5 MB. Commit the
pictures it writes on their own, apart from code. Browsers keep the files, so pictures that change need new file names
in the manifest. The play page's build copies the same files into its `maps/`
folder, so Frag16 Server's Docker image serves them too.

### Radar pictures

The HUD's radar shows each map seen straight down with north up (`design/hud-radar-map.html`), from the same tool:
the stock maps and Frag16's map pack, at 3 map units a pixel, drawn at twice that detail and averaged down, toned
down so the radar's marks lead. Each map gets a JPEG of its colours (`<map>.radar.jpg`) and a PNG of where the map is
(`<map>.radar-mask.png`), beside the other pictures, and its place in the map goes into
`packages/protocol/src/radarPlacements.ts`, which the tool writes (keeping the maps it didn't draw).

```sh
npm run map-radar -- "/path/to/Half-Life" --pack /path/to/frag16-maps     # every stock map and every map in the pack
npm run map-radar -- "/path/to/Half-Life" --pack /path/to/frag16-maps --map de_dust2   # one map (repeat --map)
```

`--pack` is the folder holding the pack's `cstrike/`. The look is `RADAR_LOOK` in
`tools/map-pictures/src/radar.ts`; `RADAR_TWEAKS` there leaves out what would hide a map's play area from above
(a roof, a sheet over it, a texture on tops no player sees). The 56 maps come to about 15 MB. Look at every picture
before committing it, and commit them on their own, apart from code.

## The README's pictures

The README shows the site's own screenshots (`apps/site/src/assets/shots`), so it and frag16.com show the same screens.
`tools/readme-art` makes everything else from them with sharp: a slideshow for each section (Docker's control page,
the server app and the game client) as an animated WebP, in which a progress bar fills under each picture and the next
wipes in behind a gold edge; a thumbnail of each picture, which the README links to the screenshot itself; and the
cards. It writes them to `docs/assets/readme/` and the tables and card rows between the `readme-art` markers in
`README.md`, sized to fill GitHub's 810-pixel column with each slideshow as tall as its thumbnails.

```sh
npm run readme-art                  # everything: about a minute and a half
npm run readme-art -- client cards  # only these (docker, server-app, client, cards)
```

What each section shows and says is `SECTIONS` in `tools/readme-art/src/sections.ts`, and the cards are `CARDS` there.
After the site's screenshots change, run it and commit the images with `README.md`. Its tests check that every link
and picture in the README and `docs/` is there, sections included.

## The festive logo

On festive days the mark in Frag16 Server's title bar and frag16.com's header dresses up for the day, and so do the
tab icons (`design/festive-logo.html`, option B: the ring takes the day's colours and shape, and the 16 stays). The 23
days and their rules are in `packages/theme/src/festive/days.ts`: a holiday beats a minor day, then the shorter span
wins, and Easter, the equinoxes and solstices are worked out while the lunar days come from tables that run to 2030
at least. Each day's name and words are in `about.ts`, its drawing in `marks.ts`, and `dress.ts` swaps the drawing in at
the plain mark's drawn size, adds the card (on hover, keyboard focus, or a press and hold on a touch screen), sets the
tab icon and checks again after midnight. The card's look, April Fools' turn and the flames' flicker are in
`packages/theme/scss/_festive.scss`; motion stops under reduced motion.

The day is the reader's own, so it is worked out in the browser. To dress the mark before the first paint, both run a
small classic script right after it: Frag16 Server's `src/renderer/festive.ts` is built to `festive.js`, and the
site's `src/scripts/festive.ts` is bundled into an inline script when it builds (`src/build/inline-scripts.ts`).
Before a lunar table runs out, add the next years from the same sources.

## Updating the Xash3D engine

Frag16 Server installs the engine and Counter-Strike server module it was tested with, never whatever FWGS published last.
FWGS keeps only its latest build, so ours are on an `engine-<date>` pre-release of this repository, with their source
code, and `apps/server/src/main/engine-pin.ts` names their sizes and SHA-256. Nothing changes until someone moves the pin.
Do that from time to time, about once a month, as upstream fixes security problems too:

1. Read [what changed upstream](https://github.com/FWGS/xash3d-fwgs/commits/master) since the commit in `engine-pin.ts`.
2. On a new branch, run `npm run pin:engine --prefix apps/server -- <yyyy-mm-dd>` with today's date. It needs `git`, and
   `gh` and Wrangler signed in. It publishes the new builds, rewrites the pin and copies the builds to
   [the backup](#the-backup-of-our-downloads). Add `--dry-run` to try it without any of these.
3. If it says FWGS lacks a system's file, find an earlier run of
   [cs16-client's CI](https://github.com/FWGS/cs16-client/actions) that has all of them, and add `--client-run <run id>`.
4. Open a pull request with the new pin. CI runs real servers with the new builds on Linux and Windows; try macOS
   yourself. If anything breaks, fix it there or drop the branch: installs stay on the old pin.

Keep the older `engine-` releases: versions of Frag16 Server already installed download from them. A new pin reaches
new installs, Docker servers when their image is updated, and desktop servers when their host updates the app and then
presses **Update engine** in Settings. The engine folder's `.frag16-engine-release` says which release it came from.

## Updating the plugins' source code

`apps/server/native/build.py` builds AMX Mod X, Metamod-P and War3FT from our own copies of their source code, so nothing
breaks when an author deletes, renames or rewrites a repository. The copies are `plugin-sources-<date>` releases of
[frag16-other-assets](https://github.com/TautvydasDerzinskas/frag16-other-assets/releases), and
`apps/server/native/sources.json` names each one's repository, revision and SHA-256. To move to newer code:

1. On a new branch, change the `revision` in `sources.json`.
2. Run `npm run pin:sources --prefix apps/server -- <yyyy-mm-dd>` with today's date. It needs `git`, and
   `gh` and Wrangler signed in. It publishes copies of every source, writes their SHA-256 to `sources.json` and copies
   them to [the backup](#the-backup-of-our-downloads). Add `--dry-run` to try it without any of these.
3. Run `npm run build:amxx --prefix apps/server`, fix the patches in `native/` that no longer apply, and open a pull
   request.

Keep the older `plugin-sources-` releases: older commits build from them.

## The backup of our downloads

The engine builds, the map pack, the plugins' source code and Zombie Plague's archives are on GitHub releases, with a
second copy at `downloads.frag16.com`, the Cloudflare R2 bucket `frag16-downloads`. When GitHub gives an error, can't be
reached or has another file than the pinned one, the app's engine install and update, the map pack's build step and
`native/build.py` take the file from there. The pinned size and SHA-256 apply to both. **Re-fetch maps** in Settings
uses GitHub only, since only GitHub says which map pack is the latest.

Files are at `<folder>/<file>`: the folder is the release's tag (`engine-<date>`, `plugin-sources-<date>`,
`zombie-plague-<version>`), or `map-pack-<version>`. The bucket is locked with no end date, so files can't be changed or
deleted, and released versions can count on them.

`npm run backup --prefix apps/server` copies what the current pins need and the bucket lacks, and `-- --dry-run` only
lists it. The pin scripts copy their own release. Run it by hand after pinning a new map pack in `pack-archive.ts`, or
when an upload failed. It needs `gh` signed in, and `npx wrangler login` (in `apps/registry`) to the account that holds
frag16.com. CI never uploads, so it has no key for the bucket.
