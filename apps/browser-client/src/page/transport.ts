import type { Transport } from "../../../web/lib/game/transport/types";
import { assembler, fragments } from "../../../../packages/protocol/src/webPackets";
import { fileReader, fileRequest, LANES, MISSING } from "../../../../packages/protocol/src/webFiles";

type Endpoint = { base: string; fingerprints: readonly string[] };
type Lane = { read: ReturnType<typeof fileReader>; index: number; sequence: number };

/** The site pins the host's short-lived certificate. The game and files share this session. */
export function connect({ base, fingerprints }: Endpoint) {
  if (!fingerprints.length || fingerprints.some((pin) => !/^[a-f0-9]{64}$/.test(pin)))
    throw Error("Invalid server certificate fingerprint");
  const session = new WebTransport(base + "play", {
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
  async function get(url: string, init?: RequestInit) {
    if (!url.startsWith(base)) throw Error("Invalid game download");
    const path = url.slice(base.length);
    const signal = init?.signal;
    signal?.throwIfAborted();
    await ready;
    if (closed) throw Error("Web play disconnected");
    const free = pool.shift() ?? (await new Promise<Lane>((resolve, reject) => waiting.push({ resolve, reject })));
    const { read, index } = free;
    let resend: ReturnType<typeof setInterval> | undefined;
    const deadline = setTimeout(failed, 90000);
    try {
      const request = fileRequest(index, free.sequence++, path);
      stats.requests++;
      await writer.write(request);
      resend = setInterval(() => {
        stats.retries++;
        void writer.write(request).catch(failed);
      }, 500);
      const n = await read.size();
      clearInterval(resend);
      if (n === MISSING) return new Response(null, { status: 404 });
      const cap =
        path === "server.json" ? 16384 : path.startsWith("content/manifest.json") ? 8 * 1024 * 1024 : 512 * 1024 * 1024;
      if (n > cap) throw Error("Invalid file length");
      const data = await read.bytes(n);
      signal?.throwIfAborted();
      return new Response(data);
    } catch (error) {
      if (!signal?.aborted) failed();
      throw error;
    } finally {
      clearInterval(resend);
      clearTimeout(deadline);
      const next = waiting.shift();
      if (next) next.resolve(free);
      else pool.push(free);
    }
  }
  const link: Transport = {
    ready,
    fetchContent: get,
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
    if (!current || current.closed) current = connect(place);
    return current;
  }
  return {
    get: async (url: string, init?: RequestInit) => {
      clearTimeout(idle);
      return connection().get(url, init).finally(scheduleClose);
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
