# Direct browser smoke test

This runs the production WebTransport server, content worker and web client transport against a game with bots.
The local page bypasses profile setup, uses an empty cache and joins a team. A pass requires frames and game
datagrams flowing in both directions after joining. `verify` first tries an incorrect certificate fingerprint.
The test site reads the local host's status directly in place of a registry. No server registers publicly.

## Local host

From the repository root, install the normal root and `apps/server` dependencies. Set `GAME_DATA_DIR` to an
absolute path containing `valve/` and `cstrike/` outside the repository. With Node 24, build the test bundles.

```sh
npm run build:web --prefix apps/server
node --import tsx tools/dev-bridge/webtransport/build.ts
```

Run these in separate terminals, with `GAME_DATA_DIR` exported in the first two.

```sh
BOTS=3 npm run dev:server
node apps/server/.runtime/webtransport/host.js
node tools/dev-bridge/webtransport/site.ts
```

Open [the test](http://127.0.0.1:4175/?verify) and keep the tab visible, or run the probes with installed
Chrome and Playwright's Firefox. Add `auto` to the URL to leave the match after verification.

```sh
node apps/server/node_modules/playwright-core/cli.js install firefox
node tools/dev-bridge/webtransport/probe.ts chrome
node tools/dev-bridge/webtransport/probe.ts firefox
```

## Linux x64 host in Colima

Keep the test site running. For UDP forwarding on a stopped Colima profile, use
`colima start --activate=false --save-config=false --port-forwarder grpc`. This runs the plain engine with bots,
using the server image's production npm dependencies. It skips the admin page and AMX Mod X.

```sh
docker --context colima build --platform linux/amd64 --target runtime-deps -f apps/server/Dockerfile -t frag16-local-services:check .
out="$PWD/.cache/wt-linux"
mkdir -p "$out"
docker --context colima run --rm --platform linux/amd64 -v "$out:/lab" frag16-local-services:check node scripts/install-engine.ts /lab/engine
docker --context colima run --rm --init --name frag16-wt-lab --platform linux/amd64 \
  -p 127.0.0.1:27117:27116/udp -p 127.0.0.1:27117:27116/tcp \
  -v "$out:/lab" -v "$GAME_DATA_DIR:/game:ro" -v "$PWD/apps/server/.runtime/webtransport:/repo/apps/server/test:ro" \
  -e LAB_DOCKER=1 -e GAME_DATA_DIR=/game frag16-local-services:check \
  sh -c 'node test/linux.js & node test/host.js; wait'
```

Open [the Docker test](http://127.0.0.1:4175/?docker&verify), or pass `'docker&verify'` after the probe's browser name.
Stop the container with `docker --context colima stop frag16-wt-lab`. This checks local UDP forwarding and browser
compatibility. It does not measure internet latency or capacity.
