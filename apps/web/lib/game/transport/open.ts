import { type LocalPlay, servicePath } from "@frag16/protocol";
import { z } from "zod";
import type { Transport } from "./types";
import { connect } from "./webTransport";

/** Docker and dev pages request access from their host. The site and desktop client supply their own link. */
export type BridgeTarget = { kind: "host"; url: string } | { kind: "link"; open: () => Transport };

const port = z.number().int().min(1024).max(65535);
const endpoint = z.object({
  gamePort: port,
  servicePort: port,
  fingerprints: z
    .array(z.string().regex(/^[a-f0-9]{64}$/))
    .min(1)
    .max(2),
  ticket: z.string().regex(/^\d{13}\.[a-f0-9]{64}$/),
}) satisfies z.ZodType<LocalPlay>;

export function openTransport(target: BridgeTarget): Transport {
  if (target.kind === "link") return target.open();
  const url = new URL(target.url);
  const stop = new AbortController();
  let link: Transport | undefined;
  let pending: Promise<void> | undefined;
  let deliver: Parameters<Transport["onDatagram"]>[0] | undefined;
  let disconnected: Parameters<Transport["onClose"]>[0] | undefined;

  async function start() {
    const response = await fetch(url, {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      // The play page defaults to no-referrer. Send its origin for the ticket, without its path or query.
      referrerPolicy: "origin",
      signal: AbortSignal.any([stop.signal, AbortSignal.timeout(10000)]),
    });
    if (!response.ok) throw Error("Web play is unavailable. Check that the server is running.");
    const { gamePort, servicePort, fingerprints, ticket } = endpoint.parse(await response.json());
    stop.signal.throwIfAborted();
    // Use the page's host even behind an HTTPS proxy. The game listener binds IPv4.
    const host = ["localhost", "[::1]"].includes(url.hostname) ? "127.0.0.1" : url.hostname;
    const base = `https://${host}:${servicePort}${servicePath(gamePort)}`;
    try {
      link = connect({ base, fingerprints, ticket }).link;
      await link.ready;
    } catch {
      throw Error(`Can't reach the game server. Check that UDP port ${servicePort} is open on ${host}.`);
    }
    if (deliver) link.onDatagram(deliver);
    if (disconnected) link.onClose(disconnected);
  }

  return {
    // The engine awaits ready after installing content. Don't age the ticket or idle a session during downloads.
    get ready() {
      return (pending ??= start());
    },
    send(packet) {
      link?.send(packet);
    },
    onDatagram(listener) {
      deliver = listener;
      link?.onDatagram(listener);
    },
    onClose(listener) {
      disconnected = listener;
      link?.onClose(listener);
    },
    close() {
      stop.abort();
      link?.close();
    },
  };
}
