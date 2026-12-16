# Updating and settings

For Frag16 Self-hosted Server in Docker ([Host with Docker](../README.md#host-with-docker)). The
[server app](server-app.md#updates) and the [game client](client-app.md#updates) have their own.

## New releases

Frag16 Server checks GitHub for a new release at start and every 6 hours. The bell in the header, and the version at
the end of the status bar, open **Updates**: whether a newer release is out, how to update, and what each release
brought. Offline or on a LAN it says it couldn't check, and still shows the notes it read before.

## Updating

If you published the game ports on TCP, replace that TCP range with `27023:27023/tcp` and `27023:27023/udp`
before updating. Keep the existing game UDP ports and control page mapping. For public servers, allow and forward
both protocols on port 27023 for listing, downloads and browser play.

Run `docker compose pull && docker compose up -d`. Settings, the engine and the game data stay in the volume; back it
up to keep them. The servers that were running when the container stopped start again with the new one. `latest` is
always the newest release, and each release is also tagged with its version (such as `:0.1.0`) and its minor line
(`:0.1`, which takes that line's fixes) to stay on one.

With `docker run`, pull `ghcr.io/tautvydasderzinskas/frag16-server`, remove the container and run it again with the
updated port mappings and the same data volume.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `FRAG16_LISTED` | listed | `0` keeps every server off frag16.com's list and Xash3D's master servers |
| `FRAG16_REGISTRY` | frag16.com | `0` keeps a listed server off frag16.com's list only |
| `FRAG16_GAME_DATA` | unset | `steam` downloads missing game data at start, for hosts that never open the page |
| `FRAG16_WEB_PORT` | `8080` | The control page's TCP port inside the container |

## More

- [Keep the control page private](control-page-private.md): an SSH tunnel, or a reverse proxy.
- [apps/server/README.md](../apps/server/README.md#docker): the Docker image, in detail.
