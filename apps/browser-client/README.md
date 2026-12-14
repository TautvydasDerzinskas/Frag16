# Frag16 web play

Plays frag16.com's servers in the browser, with the web client's game screen (`apps/web` `components/game`) and every
Frag16 overlay. It comes in two parts:

- **The page**, at `https://frag16.com/play/?server=<ip>:<port>`. frag16.com serves it with the site's own files
  (Cloudflare), with the engine's and the Counter-Strike client's WebAssembly and their packs beside it in
  `/play/build/`, about 33 MB that cost the VPS nothing. Leaving the game goes back to the site's server list.
  `scripts/page.ts` builds it; the site's build puts it in its `dist/play`.
- **The service**, at `https://play.frag16.com`, on a VPS. It runs what Cloudflare's free plan can't: a WebSocket for
  each player, relayed to the game server over UDP, as long as the match lasts. It also sends the page the rest of the
  game's files: Valve's game data (downloaded from Steam into its volume on the first start), Frag16's map pack (in
  the image), and each server's own files, fetched from the server's game port as Frag16's game client fetches them.
  It links only to servers frag16.com lists, at public addresses, and only for pages on frag16.com.

```
browser ── frag16.com/play/ (page, engine, packs) ─────────── Cloudflare
   │
   ├── https://play.frag16.com/servers/<ip:port>/server.json   the server, asked over UDP (A2S_INFO)
   ├── https://play.frag16.com/servers/<ip:port>/content/…     manifest.json and game files
   └── wss://play.frag16.com/servers/<ip:port>/socket          the game's datagrams ── UDP ── the game server
```

## Run it on a VPS

CI publishes the image from main as `ghcr.io/tautvydasderzinskas/frag16-browser-client:latest` (and as each commit,
`:sha-<commit>`). Linux x64 only. GitHub makes a new package private: make it public in its settings once, or
`docker login ghcr.io` on the VPS with a token that can read packages.

```sh
docker run -d --name frag16-play --restart unless-stopped \
  -p 127.0.0.1:8080:8080 -v frag16-play:/data \
  -e FRAG16_CLIENT_IP_HEADER=cf-connecting-ip \
  ghcr.io/tautvydasderzinskas/frag16-browser-client:latest
docker logs -f frag16-play
```

The first start downloads Valve's game data from Steam into the volume, about 600 MB, which takes a few minutes; joins
answer 503 until then, and `GET /healthz` says `"ready": true` when it's done. A folder that already holds `valve/` and
`cstrike/` can be mounted at `/data/game` (read-only is fine) to skip the download.

Put it behind the reverse proxy that serves the VPS's other sites, which ends TLS for `play.frag16.com`:

```caddy
play.frag16.com {
	reverse_proxy 127.0.0.1:8080
}
```

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Real-IP $remote_addr;
    # A match is one long connection; the service pings it every 25 seconds.
    proxy_read_timeout 1h;
}
```

Then point `play.frag16.com` at the VPS in Cloudflare's DNS. Either way works:

- **Proxied (orange cloud)**: Cloudflare carries the WebSockets (every plan does) and hides the VPS's address. Set
  `FRAG16_CLIENT_IP_HEADER=cf-connecting-ip`, as above. Without it every player seems to come from a few Cloudflare
  addresses, and the per-address limit turns them away. Use SSL/TLS mode **Full (strict)**: the proxy on the VPS has a
  certificate of its own, and Flexible would loop on its redirect to HTTPS. Then let Cloudflare keep the game's files
  (below).
- **DNS only (grey cloud)**: players reach the VPS directly. Set `FRAG16_CLIENT_IP_HEADER` to the header your proxy
  sets (`x-real-ip` in the nginx example; Caddy sets `x-forwarded-for`), or leave it out if nothing is in front.

Only the proxy should reach port 8080 (the `127.0.0.1:` in `-p` does that): a header the service trusts is a header
anyone reaching it directly could set.

Once `https://play.frag16.com/healthz` answers, open `https://frag16.com/play/?server=<ip>:<port>` for a server in the
list to play. The site's **Play on web** menu item links there once it's switched on.

### Let Cloudflare keep the game's files

A game file's address names its hash (`?h=<sha256>`), so its bytes never change. The service marks such a file
`Cache-Control: public, max-age=31536000, immutable` when its bytes hash to that, the page on frag16.com asked, and
`FRAG16_ORIGINS` names that one page: a shared cache keeps one copy for every request, with the CORS header it was
first sent with. Everything else is `no-cache`: a map's file list, a server's state, a refusal.

Cloudflare keeps only some file types by default, and none of the game's (`.wav`, `.mdl`, `.spr`, `.bsp`), so add a
Cache Rule (Caching → Cache Rules → Create rule):

- **When**: hostname equals `play.frag16.com` and URI path contains `/content/`
- **Then**: Eligible for cache, Edge TTL "Use cache-control header if present"

Cloudflare then sends each file from the place nearest the player once it has it, and the VPS sends it about once for
each of Cloudflare's places and each server, not once for each player. A response header `cf-cache-status: HIT` shows
a kept file.

Updating: `docker pull` the image and recreate the container with the same volume. Players in a match lose their game
when it stops, so update when the servers are quiet.

## Settings

Environment variables; the image sets the folders.

| Variable | Default | What |
| --- | --- | --- |
| `FRAG16_CLIENT_IP_HEADER` | none | The header the proxy puts the player's address in (`cf-connecting-ip`, `x-real-ip`, `x-forwarded-for`: its last address) |
| `FRAG16_MAX_LINKS` | 256 | Players linked at once, over every server |
| `FRAG16_MAX_LINKS_PER_IP` | 8 | Players linked at once from one address: a household, a school's network |
| `FRAG16_ORIGINS` | `https://frag16.com` | The pages that may play through it, comma separated |
| `FRAG16_SITE` | `https://frag16.com` | Where the service's own address sends a visitor (its `/servers/`) |
| `FRAG16_LIST_URL` | `https://frag16.com/api/servers` | frag16.com's server list: the only servers it links to |
| `FRAG16_PORT` | 8080 | The HTTP port |
| `FRAG16_DATA` | `/data` | The volume: `game/` (Valve's game data) and `servers/` (each server's own files, removed after 7 days unplayed) |
| `FRAG16_GAME` | `$FRAG16_DATA/game` | Valve's game data, elsewhere |
| `FRAG16_ALLOW_PRIVATE` | 0 | 1 links to servers at private addresses: for development only |

## What it takes

A player's link carries what the game sends: up to about 25 KB/s from the server (the game's `rate`) and a few KB/s
to it. The service receives the one and passes it on, so 200 players come to about 5 MB/s (40 Mbit/s) in and the same
out. What a player sends is capped at 200 datagrams and 64 KB a second, well above what a match needs. A player's
first join of a server downloads the files the page's build doesn't carry, about 75 MB for a stock map, which the
browser keeps for next time: from the VPS alone, on a 1 Gbit/s link, between one and two cold joins a second, and far
more once Cloudflare keeps the files (above). The service is one Node
process, which passes the game's datagrams on without reading them.

## Development

The local list (docs/DEVELOPMENT.md, "The server list") names the servers the service may link to, and serves the site
with the page in it:

```sh
cd apps/registry && npx wrangler d1 migrations apply frag16 --local && cd ../..
FRAG16_SERVICE=http://localhost:8080 npm run dev -w @frag16/registry -- --var ALLOW_PRIVATE:1   # http://127.0.0.1:8787
npm run build -w @frag16/browser-client                                                         # into dist/
FRAG16_ORIGINS=http://127.0.0.1:8787 FRAG16_SITE=http://127.0.0.1:8787 FRAG16_LIST_URL=http://127.0.0.1:8787/api/servers \
  FRAG16_GAME=$PWD/.cache/game-data FRAG16_DATA=$PWD/.cache/play-service FRAG16_ALLOW_PRIVATE=1 \
  npm start -w @frag16/browser-client                                                           # http://localhost:8080
```

Start the server app with `FRAG16_REGISTRY=http://127.0.0.1:8787/api/servers` so the list names its server, run the
list's checks once (`curl "http://127.0.0.1:8787/__scheduled?cron=*+*+*+*+*"`), and open
`http://127.0.0.1:8787/play/?server=<its address>`.

`tests/docker-smoke.ts` runs the image the way the VPS does and checks it end to end; CI runs it on every push.
