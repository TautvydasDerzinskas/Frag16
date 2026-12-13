# syntax=docker/dockerfile:1
# Outpost in one container: a Counter-Strike 1.6 server (Xash3D FWGS, the CS server module, Metamod-P, AMX Mod X and
# YaPB), the web page that runs it, on port 8080, and the play page at /play/ that joins it from a browser. Valve's
# game data is never in the image: the page downloads it from Steam into the /data volume, or you mount a folder
# holding valve and cstrike at /data/game.
# Build from the repository root (Linux x64 only, the engine's and SteamCMD's platform):
#   docker build --platform linux/amd64 -f apps/outpost/Dockerfile -t outpost .
#   docker run -d -p 8080:8080 -p 27015:27015/udp -v outpost:/data outpost
# CI has already fetched the engine and built AMX Mod X when it builds the image, so it passes those folders in place
# of the engine and amxx stages (--build-context engine=<folder> --build-context amxx=<folder>) and the build itself
# asks GitHub for nothing.

# AMX Mod X, Metamod-P and the bundled plugins, built as CI builds them: on the oldest supported Ubuntu, so the
# libraries ask for no newer C library than most systems have.
FROM ubuntu:22.04 AS amxx-build
RUN apt-get update -qq \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends \
    ca-certificates clang git python3 zlib1g-dev \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /outpost
COPY apps/outpost/native native
RUN python3 native/build.py

FROM scratch AS amxx
COPY --from=amxx-build /outpost/build/amxx-linux-x64 /

# The engine, CS server module and YaPB from FWGS's releases, stamped for the volume.
FROM node:24-bookworm-slim AS engine-download
WORKDIR /repo/apps/outpost
COPY apps/outpost/package.json ./
COPY apps/outpost/scripts scripts
COPY apps/outpost/src src
RUN node scripts/install-engine.ts /engine

FROM scratch AS engine
COPY --from=engine-download /engine /

# The web page and its server.
FROM node:24-bookworm-slim AS app
WORKDIR /repo/apps/outpost
COPY packages/theme /repo/packages/theme
COPY apps/outpost/package.json apps/outpost/package-lock.json ./
# The desktop app's Electron is a build dependency here, never run.
RUN ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --no-audit --no-fund
COPY apps/outpost/scripts scripts
COPY apps/outpost/src src
RUN npm run build:web

# The play page (apps/play): the web client's game screen and the server side behind it, with the engine's files from
# npm and the Counter-Strike client's from jsDelivr, checked against their pins. It is built in the repository's root
# workspace from the parts of the web app the game uses.
FROM node:24-bookworm-slim AS play-build
WORKDIR /repo
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY apps/web/package.json apps/web/tsconfig.json apps/web/
COPY apps/gateway/package.json apps/gateway/
COPY apps/worker/package.json apps/worker/
COPY apps/play/package.json apps/play/
COPY packages packages
COPY tools/dev-bridge/package.json tools/dev-bridge/
COPY tools/dev-content/package.json tools/dev-content/
COPY tools/host-sim/package.json tools/host-sim/
# Only the play page's packages. No install scripts: the root's would set up git hooks with a husky it doesn't install
# here, and none of these packages needs one.
RUN npm ci --workspace @outpost/play --ignore-scripts --no-audit --no-fund
COPY apps/web/app/globals.scss apps/web/app/
COPY apps/web/components/Icons.tsx apps/web/components/
COPY apps/web/components/game apps/web/components/game
COPY apps/web/lib/game apps/web/lib/game
COPY apps/outpost/src apps/outpost/src
COPY apps/play apps/play
RUN npm run build --workspace @outpost/play -- /play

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

FROM node:24-bookworm-slim
# tini passes stop signals to Outpost, which stops the game server cleanly. SteamCMD is a 32-bit program.
RUN apt-get update -qq \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends ca-certificates lib32gcc-s1 tini \
  && rm -rf /var/lib/apt/lists/*
COPY --from=steamcmd --chown=node:node /opt/steamcmd /opt/steamcmd
COPY --from=amxx / /opt/outpost/amxx-linux-x64
COPY --from=engine / /opt/outpost/engine-v1
COPY --from=app /repo/apps/outpost/dist-web /opt/outpost
COPY --from=play / /opt/outpost/play
COPY LICENSE /opt/outpost/LICENSE
RUN mkdir /data && chown node:node /data
USER node
ENV OUTPOST_DATA=/data \
    OUTPOST_ENGINE=/opt/outpost/engine-v1 \
    OUTPOST_AMXX=/opt/outpost/amxx-linux-x64 \
    OUTPOST_STEAMCMD=/opt/steamcmd/steamcmd.sh \
    OUTPOST_WEB_PORT=8080
VOLUME /data
EXPOSE 8080/tcp 27015/udp
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.OUTPOST_WEB_PORT}/`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["tini", "--"]
CMD ["node", "/opt/outpost/web.cjs"]
