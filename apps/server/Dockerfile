# syntax=docker/dockerfile:1
# Frag16 Server in one container: up to 8 Counter-Strike 1.6 servers (Xash3D FWGS, the CS server module, Metamod-P,
# AMX Mod X and YaPB), the web page that runs them, on port 8080, and each one's play page that joins it from a
# browser. Valve's game data is never in the image: the page downloads it from Steam into the /data volume, or you mount
# a folder holding valve and cstrike at /data/game. Every server reads the same game data.
# Build from the repository root (Linux x64 only, the engine's and SteamCMD's platform):
#   docker build --platform linux/amd64 -f apps/server/Dockerfile -t frag16-server .
#   docker run -d -p 8080:8080 -p 27015-27022:27015-27022/udp -p 27023:27023/tcp -p 27023:27023/udp -v frag16-server:/data frag16-server
# CI has already fetched the engine and the map pack and built AMX Mod X when it builds the image, so it passes those
# folders in place of the engine, maps and amxx stages (--build-context engine=<folder> --build-context maps=<folder>
# --build-context amxx=<folder>) and the build itself asks GitHub for nothing.

# AMX Mod X, Metamod-P and the bundled plugins, built as CI builds them: on the oldest supported Ubuntu, so the
# libraries ask for no newer C library than most systems have.
FROM ubuntu:22.04 AS amxx-build
RUN apt-get update -qq \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
    ca-certificates clang git python3 zlib1g-dev \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /frag16
COPY apps/server/native native
RUN python3 native/build.py

FROM scratch AS amxx
COPY --from=amxx-build /frag16/build/amxx-linux-x64 /

# The engine, CS server module and YaPB src/main/engine-pin.ts pins, stamped for the volume.
FROM node:24-bookworm-slim AS engine-download
WORKDIR /repo/apps/server
COPY apps/server/package.json ./
COPY apps/server/scripts scripts
COPY apps/server/src src
RUN node scripts/install-engine.ts /engine

FROM scratch AS engine
COPY --from=engine-download /engine /

# Frag16's map pack: the release scripts/fetch-maps.ts pins, checked by its SHA-256.
FROM node:24-bookworm-slim AS maps-download
WORKDIR /repo/apps/server
COPY packages/protocol/src/maps.ts /repo/packages/protocol/src/maps.ts
COPY apps/server/package.json ./
COPY apps/server/scripts scripts
COPY apps/server/src src
RUN node scripts/fetch-maps.ts /map-pack

FROM scratch AS maps
COPY --from=maps-download /map-pack /

# The web page and its server.
FROM node:24-trixie-slim AS app
WORKDIR /repo/apps/server
COPY packages/theme /repo/packages/theme
COPY apps/server/package.json apps/server/package-lock.json ./
# The desktop app's Electron is a build dependency here, never run.
RUN ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --no-audit --no-fund
COPY apps/server/scripts scripts
COPY apps/server/src src
# Direct play uses the shared content protocol and WebTransport session limits.
COPY packages/protocol /repo/packages/protocol
COPY packages/content /repo/packages/content
COPY apps/play/src/server /repo/apps/play/src/server
COPY tsconfig.base.json /repo/tsconfig.base.json
RUN npm run build:web
FROM app AS runtime-deps
RUN npm prune --omit=dev --ignore-scripts --no-audit --no-fund

# The play page (apps/play): the web client's game screen and the server side behind it, with the engine's files from
# npm and the Counter-Strike client's from jsDelivr, checked against their pins. It is built in the repository's root
# workspace from the parts of the web app the game uses.
FROM node:24-bookworm-slim AS play-build
WORKDIR /repo
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY apps/web/package.json apps/web/tsconfig.json apps/web/
COPY apps/play/package.json apps/play/
COPY packages packages
COPY tools/dev-bridge/package.json tools/dev-bridge/
COPY tools/dev-content/package.json tools/dev-content/
COPY tools/map-pictures/package.json tools/map-pictures/
# Only the play page's packages. No install scripts: the root's would set up git hooks with a husky it doesn't install
# here, and none of these packages needs one.
RUN npm ci --workspace @frag16/play --ignore-scripts --no-audit --no-fund
COPY apps/web/app/globals.scss apps/web/app/
COPY apps/web/components/Icons.tsx apps/web/components/
COPY apps/web/components/game apps/web/components/game
COPY apps/web/lib/game apps/web/lib/game
COPY apps/server/src apps/server/src
COPY apps/play apps/play
COPY apps/site/public/maps apps/site/public/maps
COPY apps/site/src/assets/shots/game/classic-bomb-planted.webp apps/site/src/assets/shots/game/
RUN npm run build --workspace @frag16/play -- /play

FROM scratch AS play
COPY --from=play-build /play /

# SteamCMD, which downloads the game data. Its first run updates it from Steam, which sometimes takes more than one try
# (as in CI's game-data job), so the image ships it updated and a container's first run doesn't depend on that.
FROM debian:bookworm-slim AS steamcmd
RUN apt-get update -qq \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends ca-certificates curl lib32gcc-s1 \
  && mkdir -p /opt/steamcmd \
  && curl -fsSL https://steamcdn-a.akamaihd.net/client/installer/steamcmd_linux.tar.gz | tar -xz -C /opt/steamcmd
RUN for attempt in 1 2 3 4 5; do \
      /opt/steamcmd/steamcmd.sh +quit && break; \
      if [ "$attempt" = 5 ]; then exit 1; fi; \
      echo "SteamCMD update failed (attempt $attempt of 5), trying again."; sleep 10; \
    done

FROM node:24-trixie-slim
# tini passes stop signals to Frag16 Server, which stops the game server cleanly. SteamCMD is a 32-bit program.
RUN apt-get update -qq \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends ca-certificates lib32gcc-s1 tini \
  && rm -rf /var/lib/apt/lists/*
COPY --from=steamcmd --chown=node:node /opt/steamcmd /opt/steamcmd
COPY --from=amxx / /opt/frag16-server/amxx-linux-x64
COPY --from=engine / /opt/frag16-server/engine-v1
COPY --from=maps / /opt/frag16-server/map-pack
COPY --from=runtime-deps /repo/apps/server/node_modules /opt/frag16-server/node_modules
COPY --from=app /repo/apps/server/dist-web /opt/frag16-server
# Render the login symbols as PNGs using the same native renderer that builds the app icons.
COPY --from=app /repo/apps/server/node_modules/@resvg /opt/frag16-server/node_modules/@resvg
COPY --from=play / /opt/frag16-server/play
COPY LICENSE /opt/frag16-server/LICENSE
RUN mkdir /data && chown node:node /data
USER node
# The release's version, which frag16.com's server list shows; CI passes it when it publishes the image.
ARG VERSION=dev
ENV FRAG16_VERSION=$VERSION \
    FRAG16_DATA=/data \
    FRAG16_ENGINE=/opt/frag16-server/engine-v1 \
    FRAG16_AMXX=/opt/frag16-server/amxx-linux-x64 \
    FRAG16_MAP_PACK=/opt/frag16-server/map-pack \
    FRAG16_STEAMCMD=/opt/steamcmd/steamcmd.sh \
    FRAG16_WEB_PORT=8080
VOLUME /data
# Native games use UDP 27015-27022. All games share 27023 for WebTransport, status and downloads.
EXPOSE 8080/tcp 27015-27023/udp 27023/tcp
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.FRAG16_WEB_PORT}/`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["tini", "--"]
CMD ["node", "/opt/frag16-server/web.cjs"]
