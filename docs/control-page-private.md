# Keep the control page private

For Frag16 Self-hosted Server in Docker ([Host with Docker](../README.md#host-with-docker)). The
[server app](server-app.md) shows its controls only in its own window, so this is about the Docker image's control
page on port 8080.

The control page has no sign-in: anyone who can open port 8080 can add, start, stop and reconfigure servers, type
console commands and play from the browser. Publish it only to a network you trust, or bind it to the machine
(`"127.0.0.1:8080:8080"`) and reach it through an SSH tunnel (`ssh -L 8080:localhost:8080 you@server`).

Never forward port 8080 at your router: only the game ports, as [Make it public](../README.md#make-it-public) shows.

## Behind a reverse proxy

Behind a reverse proxy (nginx, Caddy, Traefik), proxy to port 8080 and pass WebSocket upgrades through, since browser
play uses a WebSocket at each server's `/servers/<number>/play/socket`. HTTPS on the proxy also lets the browser keep
the game files between joins.

## More

- [Updating and settings](updating-and-settings.md): new releases, and the container's variables.
- [apps/server/README.md](../apps/server/README.md#docker): the Docker image, in detail.
