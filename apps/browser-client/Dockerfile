# syntax=docker/dockerfile:1
# Frag16's web play service, for play.frag16.com: it links the play page frag16.com serves at /play/ to the servers
# frag16.com lists (a WebSocket for each player, UDP to the server), and sends the page each server's game files.
# Valve's game data is never in the image: the first start downloads it from Steam into the /data volume, or you mount
# a folder holding valve and cstrike at /data/game. Frag16's map pack is in the image. README.md says how to run it.
# Build from the repository root (Linux x64 only, SteamCMD's platform):
#   docker build --platform linux/amd64 -f apps/browser-client/Dockerfile -t frag16-browser-client .
#   docker run -d -p 8080:8080 -v frag16-browser-client:/data frag16-browser-client
# CI has already fetched the map pack when it builds the image, so it passes that folder in place of the maps stage
# (--build-context maps=<folder>).

# Frag16's map pack: the release apps/server/scripts/fetch-maps.ts pins, checked by its SHA-256.
FROM node:24-bookworm-slim AS maps-download
WORKDIR /repo/apps/server
COPY packages/protocol/src/maps.ts /repo/packages/protocol/src/maps.ts
COPY apps/server/package.json ./
COPY apps/server/scripts scripts
COPY apps/server/src src
RUN node scripts/fetch-maps.ts /map-pack

FROM scratch AS maps
COPY --from=maps-download /map-pack /

# The service, bundled into one file, with the engine's files from npm and the Counter-Strike client's from jsDelivr,
# checked against their pins. It is built in the repository's root workspace, from the game client's and Frag16
# Server's modules it shares.
FROM node:24-bookworm-slim AS build
WORKDIR /repo
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY apps/browser-client/package.json apps/browser-client/
COPY packages packages
# Only the service's packages. No install scripts: the root's would set up git hooks with a husky it doesn't install
# here, and none of these packages needs one.
RUN npm ci --workspace @frag16/browser-client --ignore-scripts --no-audit --no-fund
COPY apps/client/src/main apps/client/src/main
COPY apps/server/src apps/server/src
COPY apps/browser-client apps/browser-client
RUN npm run build --workspace @frag16/browser-client -- /service

# SteamCMD, which downloads the game data. Its first run updates it from Steam, which sometimes takes more than one try,
# so the image ships it updated and a container's first run doesn't depend on that.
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
# tini passes stop signals to the service, which closes its links. SteamCMD is a 32-bit program.
RUN apt-get update -qq \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends ca-certificates lib32gcc-s1 tini \
  && rm -rf /var/lib/apt/lists/*
COPY --from=steamcmd --chown=node:node /opt/steamcmd /opt/steamcmd
COPY --from=maps / /opt/frag16-browser-client/map-pack
COPY --from=build /service /opt/frag16-browser-client
COPY LICENSE /opt/frag16-browser-client/LICENSE
RUN mkdir /data && chown node:node /data
USER node
ENV NODE_ENV=production \
    FRAG16_PORT=8080 \
    FRAG16_DATA=/data \
    FRAG16_MAP_PACK=/opt/frag16-browser-client/map-pack \
    FRAG16_STEAMCMD=/opt/steamcmd/steamcmd.sh
VOLUME /data
EXPOSE 8080/tcp
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.FRAG16_PORT}/healthz`).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["tini", "--"]
CMD ["node", "--enable-source-maps", "/opt/frag16-browser-client/server.mjs"]
