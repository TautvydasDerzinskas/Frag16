import { socketBridge } from "./socketBridge";
import type { Transport } from "./types";

/**
 * How to reach a server's bridge. Plain data, so server pages can pass it to the game screen. `dev` is tools/dev-bridge;
 * `server` is the bridge in Frag16 Server's Docker image, beside the server it runs. `link` is a link the page opens
 * itself: Frag16's game client sends the datagrams straight to the server over its own UDP socket.
 */
export type BridgeTarget =
  | { kind: "dev"; url: string }
  | { kind: "server"; url: string }
  | { kind: "link"; open: () => Transport };

export function openTransport(target: BridgeTarget): Transport {
  switch (target.kind) {
    case "link":
      return target.open();
    case "dev":
      return socketBridge(
        target.url,
        `Can't reach the game bridge at ${target.url}. Is \`npm run dev:bridge\` running?`,
      );
    case "server":
      return socketBridge(target.url, "Can't reach the game server through Frag16 Server. Is the server running?");
  }
}
