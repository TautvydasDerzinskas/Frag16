// Checks a server from outside: an HTTP request over a raw TCP socket (Workers can't send UDP) to its status reply,
// which must carry back the nonce sent. The socket comes in as `dial`, so tests need no network.
import { servicePath, STATUS_PATH, StatusReply } from "@frag16/protocol";

/** The parts of a Cloudflare socket the probe uses. */
export type Socket = {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  close(): Promise<void>;
};
export type Dial = (hostname: string, port: number) => Socket;

export type ProbeResult =
  | { ok: true; status: StatusReply }
  /** `unreachable`: nothing answered; `reply`: something answered, but not a Frag16 Server's status. */
  | { ok: false; reason: "unreachable" | "reply" };

/** A status reply is a few hundred bytes; anything past this isn't one. */
const MAX_REPLY = 8 * 1024;
export const PROBE_TIMEOUT = 4000;

/** Parses an HTTP/1.x response holding a status reply, and checks it carries `nonce`. */
export function parseReply(text: string, nonce: string): StatusReply | undefined {
  const split = text.indexOf("\r\n\r\n");
  if (split < 0 || !/^HTTP\/1\.[01] 200 /.test(text)) return undefined;
  try {
    const parsed = StatusReply.safeParse(JSON.parse(text.slice(split + 4)));
    return parsed.success && parsed.data.nonce === nonce ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

async function exchange(socket: Socket, request: string): Promise<Uint8Array> {
  const writer = socket.writable.getWriter();
  await writer.write(new TextEncoder().encode(request));
  writer.releaseLock();
  const reader = socket.readable.getReader();
  const reply = new Uint8Array(MAX_REPLY);
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done || !value) break;
    const room = MAX_REPLY - size;
    reply.set(value.subarray(0, room), size);
    size += Math.min(value.length, room);
    if (size >= MAX_REPLY) break;
  }
  return reply.subarray(0, size);
}

export async function probe(
  dial: Dial,
  ip: string,
  port: number,
  nonce: string,
  timeout = PROBE_TIMEOUT,
  servicePort?: number,
): Promise<ProbeResult> {
  let socket: Socket;
  try {
    socket = dial(ip, servicePort ?? port);
  } catch {
    return { ok: false, reason: "unreachable" };
  }
  const request =
    `GET ${servicePort ? servicePath(port).slice(0, -1) : ""}${STATUS_PATH}?nonce=${nonce} HTTP/1.1\r\nHost: ${ip}:${servicePort ?? port}\r\nUser-Agent: Frag16-Registry\r\n` +
    "Connection: close\r\n\r\n";
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), timeout);
  });
  try {
    const reply = await Promise.race([exchange(socket, request).catch(() => "failed" as const), timedOut]);
    if (typeof reply === "string" || reply.length === 0) return { ok: false, reason: "unreachable" };
    const status = parseReply(new TextDecoder().decode(reply), nonce);
    return status ? { ok: true, status } : { ok: false, reason: "reply" };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
    socket.close().catch(() => {});
  }
}
