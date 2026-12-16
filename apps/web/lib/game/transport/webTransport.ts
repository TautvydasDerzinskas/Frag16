import type { Transport } from "./types";
import { assembler, fragments } from "../../../../../packages/protocol/src/webPackets";
import { fileReader, fileRequest, LANES, MISSING, transferTimer } from "../../../../../packages/protocol/src/webFiles";

type Endpoint = { base: string; fingerprints: readonly string[]; ticket?: string };
type Lane = { read: ReturnType<typeof fileReader>; index: number; sequence: number };

// A lane can be reused only at a frame boundary. On cancellation, discard the rest of that
// response before handing the lane back. A truncated frame makes the connection unusable.
function fileBody(
  read: Lane["read"],
  remaining: number,
  signal: AbortSignal | null | undefined,
  progress: () => void,
  finish: () => void,
  fail: () => void,
) {
  let cancelled = false;
  let reading: Promise<void> | undefined;
  async function next() {
    const bytes = await read.chunk(Math.min(remaining, 64 * 1024));
    progress();
    remaining -= bytes.length;
    return bytes;
  }
  async function drain() {
    try {
      while (remaining) await next();
      finish();
    } catch {
      fail();
    }
  }
  async function pull(controller: ReadableStreamDefaultController<Uint8Array>) {
    try {
      const chunk = await next();
      if (cancelled) return;
      if (signal?.aborted) {
        controller.error(signal.reason);
        await drain();
        return;
      }
      controller.enqueue(chunk);
      if (!remaining) {
        controller.close();
        finish();
      }
    } catch (error) {
      fail();
      throw error;
    }
  }
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      reading = pull(controller);
      return reading;
    },
    async cancel() {
      cancelled = true;
      await reading;
      await drain();
    },
  });
}

/** Pin the host certificate. Local pages already serve files and only need datagrams. */
export function connect({ base, fingerprints, ticket }: Endpoint, onIdle?: () => void) {
  if (!fingerprints.length || fingerprints.some((pin) => !/^[a-f0-9]{64}$/.test(pin)))
    throw Error("Invalid server certificate fingerprint");
  const session = new WebTransport(base + "play" + (ticket ? "/" + ticket : ""), {
    requireUnreliable: true,
    serverCertificateHashes: fingerprints.map((pin) => ({
      algorithm: "sha-256",
      value: Uint8Array.from(pin.match(/../g)!, (x) => parseInt(x, 16)),
    })),
  });
  const stats = { sent: 0, received: 0, requests: 0, retries: 0 };
  let onClose: (reason: string) => void = () => {};
  let deliver: (packet: ArrayBuffer) => void = () => {};
  let closed = false;
  const pool: Lane[] = [];
  const waiting: { resolve: (lane: Lane) => void; reject: (error: Error) => void }[] = [];
  function close(unexpected = false) {
    if (closed) return;
    closed = true;
    for (const waiter of waiting.splice(0)) waiter.reject(Error("Web play disconnected"));
    session.close();
    if (unexpected) onClose("Web play disconnected. Check your connection and try again.");
  }
  const failed = () => close(true);
  void session.closed.then(failed, failed);
  let writer: WritableStreamDefaultWriter<Uint8Array>;
  async function pump() {
    const receive = assembler();
    const reader = session.datagrams.readable.getReader();
    for (;;) {
      const next = await reader.read();
      if (next.done) return;
      const packet = receive(next.value);
      if (packet) {
        stats.received++;
        deliver(packet.slice().buffer);
      }
    }
  }
  async function start() {
    await session.ready;
    const datagrams = session.datagrams;
    const output =
      "createWritable" in datagrams && typeof datagrams.createWritable === "function"
        ? (datagrams.createWritable() as WritableStream<Uint8Array>)
        : datagrams.writable;
    writer = output.getWriter();
    void pump().then(failed, failed);
    if (ticket) return;
    const streams = session.incomingUnidirectionalStreams.getReader();
    async function lane() {
      const next = await streams.read();
      if (next.done) throw Error("No file stream");
      const read = fileReader(next.value);
      const index = (await read.bytes(1))[0]!;
      if (index >= LANES) throw Error("Invalid file stream");
      return { index, read, sequence: 0 };
    }
    pool.push(...(await Promise.all(Array.from({ length: LANES }, lane))));
    if (new Set(pool.map((l) => l.index)).size !== LANES) throw Error("Duplicate file streams");
  }
  const timer = setTimeout(failed, 15000);
  const ready = start().finally(() => clearTimeout(timer));
  void ready.catch(failed);
  let outstanding = 0;
  async function get(url: string, init?: RequestInit) {
    outstanding++;
    let lane: Lane | undefined;
    let idle: ReturnType<typeof transferTimer> | undefined;
    let resend: ReturnType<typeof setInterval> | undefined;
    let finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      idle?.stop();
      clearInterval(resend);
      if (lane && !closed) {
        const next = waiting.shift();
        if (next) next.resolve(lane);
        else pool.push(lane);
      }
      if (--outstanding === 0 && !closed) onIdle?.();
    }
    function fail() {
      failed();
      finish();
    }
    try {
      if (!url.startsWith(base)) throw Error("Invalid game download");
      const path = url.slice(base.length);
      const signal = init?.signal;
      signal?.throwIfAborted();
      await ready;
      if (closed) throw Error("Web play disconnected");
      lane = pool.shift() ?? (await new Promise<Lane>((resolve, reject) => waiting.push({ resolve, reject })));
      signal?.throwIfAborted();
      const request = fileRequest(lane.index, lane.sequence, path);
      lane.sequence++;
      idle = transferTimer(fail);
      stats.requests++;
      await writer.write(request);
      resend = setInterval(() => {
        stats.retries++;
        void writer.write(request).catch(fail);
      }, 500);
      const n = await lane.read.size(idle.progress);
      clearInterval(resend);
      if (n === MISSING || n === 0) {
        finish();
        return n === MISSING ? new Response(null, { status: 404 }) : new Response(new Uint8Array());
      }
      const cap =
        path === "server.json" ? 16384 : path.startsWith("content/manifest.json") ? 8 * 1024 * 1024 : 512 * 1024 * 1024;
      if (n > cap) throw Error("Invalid file length");
      return new Response(fileBody(lane.read, n, signal, idle.progress, finish, fail));
    } catch (error) {
      if (idle) fail();
      else finish();
      throw error;
    }
  }
  const link: Transport = {
    ready,
    fetchContent: ticket ? undefined : get,
    send(packet) {
      if (!writer || closed) return;
      for (const part of fragments(packet, ++stats.sent)) void writer.write(part).catch(failed);
    },
    onDatagram(listener) {
      deliver = listener;
    },
    onClose(listener) {
      onClose = listener;
      if (closed) listener("Web play disconnected.");
    },
    close: () => close(),
  };
  return {
    get,
    link,
    stats,
    get closed() {
      return closed;
    },
  };
}

/** Release idle menu sessions. A retry or a new match gets its own transport. */
export function hostConnection(place: Endpoint) {
  let current: ReturnType<typeof connect> | undefined;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let playing = false;
  function scheduleClose() {
    clearTimeout(idle);
    if (!playing) idle = setTimeout(() => current?.link.close(), 15000);
  }
  function connection() {
    if (!current || current.closed) current = connect(place, scheduleClose);
    return current;
  }
  return {
    get: async (url: string, init?: RequestInit) => {
      clearTimeout(idle);
      return connection().get(url, init);
    },
    open() {
      playing = true;
      clearTimeout(idle);
      return connection().link;
    },
    close() {
      clearTimeout(idle);
      current?.link.close();
    },
  };
}
