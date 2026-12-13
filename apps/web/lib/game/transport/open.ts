import { socketBridge } from "./socketBridge";
import type { Transport } from "./types";

/**
 * How to reach a server's bridge. Plain data, so server pages can pass it to the game screen. `dev` is tools/dev-bridge;
 * `server` is the bridge in Frag16 Server's Docker image, beside the server it runs.
 */
export type BridgeTarget = { kind: "dev"; url: string } | { kind: "server"; url: string };

export function openTransport(target: BridgeTarget): Transport {
  switch (target.kind) {
    case "dev":
      return socketBridge(
        target.url,
        `Can't reach the game bridge at ${target.url}. Is \`npm run dev:bridge\` running?`,
      );
    case "server":
      return socketBridge(target.url, "Can't reach the game server through Frag16 Server. Is the server running?");
  }
}
