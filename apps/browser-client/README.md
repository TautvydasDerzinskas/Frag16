# Browser play on frag16.com

`apps/site` builds this client into `/play/`. The site serves the engine, client modules and bundled packs.
Invite links carry only the game address. The page looks up the matching IPv4 address and game port on
`/api/servers` and reads the services port and SHA-256 certificate fingerprints there. It opens
`https://<ipv4>:<servicePort>/servers/<gamePort>/play` with WebTransport. Only the site origin may open a session.

## Hosting and rollout

1. Apply the registry's additive `0002_web_play.sql` migration before deploying the Worker and site. The normal
   deploy job does this. Older hosts retain native play and legacy TCP status checks until upgraded.
2. Update the server and allow each game's UDP port plus the shared services port (default 27023) on TCP and UDP.
   If changing `FRAG16_SERVICES_PORT`, publish the same number inside and outside the container.
   The admin port stays separate. Docker's own play page uses the same UDP listener even when unlisted.
   Open it via HTTPS or localhost. It gets a short-lived ticket and certificate pins from its own origin.
3. Check **Play on web** from another network before retiring any running relay. The registry verifies that the
   TCP status reply matches the registration at the observed IP. It cannot verify UDP reachability.
   A browser or network without WebTransport needs the desktop client.

## Certificates

The host generates a self-signed P-256 certificate locally and sends only the fingerprints of the current
and next certificate to the registry over HTTPS. No DNS records, public certificate authority or user-installed
trust are required. The site pins those hashes. Heartbeats cannot replace them. The host generates fresh keys
on app startup, so a cached listing may take 30 seconds to catch up.

Certificates last 13 days plus one hour of clock tolerance. Starting on day 10 the host checks once a minute
for an idle listener. It switches certificates and registers the new pair. If games remain busy through day 12,
the listener restarts anyway and browser players must reconnect. Native UDP matches continue.
Keep the server clock synchronized.

## Transport

Docker runs the listener in its server process. The Electron host starts a bundled Node process for
WebTransport because Electron's V8 sandbox cannot use the QUIC library's native buffers. The helper
runs on the game host and exits with the app. No separate Node installation is needed.

Game packets use bounded fragments on unreliable datagrams. Each browser has one connected UDP socket to
the selected game on loopback. For Safari compatibility the server opens eight reliable unidirectional
streams. The client sends numbered file requests by datagram and retries until the response starts.
Hosts serve only the running game's content. The client checks file sizes and hashes before caching them.

The host allows 320 simultaneous sessions, up to 40 for one game and 40 from one address. Game slots remain
subject to the engine's settings. Eight transfers may read files at once across all games. These are limits,
not measured player capacity. See the [local browser smoke test](../../tools/dev-bridge/webtransport/README.md).
