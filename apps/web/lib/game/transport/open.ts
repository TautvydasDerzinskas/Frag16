import { devBridge } from "./devBridge";
import type { Transport } from "./types";

/** How to reach a server's bridge. Plain data, so server pages can pass it to the game screen. */
export type BridgeTarget = { kind: "dev"; url: string };

export function openTransport(target: BridgeTarget): Transport {
  switch (target.kind) {
    case "dev":
      return devBridge(target.url);
  }
}
