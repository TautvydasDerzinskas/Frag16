import { afterEach, expect, it, vi } from "vitest";
import { LANES, lengthPrefix, MISSING } from "../../../../../packages/protocol/src/webFiles";
import { hostConnection } from "./webTransport";

const base = "https://example.test/servers/27015/";

function setup() {
  vi.useFakeTimers();
  const close = vi.fn();
  const sent: number[] = [];
  const lanes: ReadableStreamDefaultController<Uint8Array>[] = [];
  const streams = new ReadableStream<ReadableStream<Uint8Array>>({
    start(outer) {
      for (let index = 0; index < LANES; index++) {
        outer.enqueue(
          new ReadableStream({
            start(lane) {
              lanes.push(lane);
              lane.enqueue(Uint8Array.of(index));
            },
          }),
        );
      }
    },
  });
  vi.stubGlobal(
    "WebTransport",
    class {
      ready = Promise.resolve();
      closed = new Promise<void>(() => {});
      incomingUnidirectionalStreams = streams;
      datagrams = {
        readable: new ReadableStream(),
        writable: new WritableStream<Uint8Array>({
          write(data) {
            sent.push(data[2]!);
          },
        }),
      };
      close = close;
    },
  );
  const host = hostConnection({ base, fingerprints: ["a".repeat(64)] });
  const get = () => host.get(base + "content/map.bsp");
  return { host, get, sent, lanes, close };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps a slow setup download alive after a parallel request and a failed request finish", async () => {
  const { get, host, lanes, close } = setup();
  const slow = get();
  const fast = get();
  lanes[1]!.enqueue(lengthPrefix(MISSING));
  expect((await fast).status).toBe(404);
  await expect(host.get("invalid")).rejects.toThrow("Invalid game download");
  await vi.advanceTimersByTimeAsync(16000);
  expect(close).not.toHaveBeenCalled();
  lanes[0]!.enqueue(lengthPrefix(3));
  lanes[0]!.enqueue(Uint8Array.of(1));
  const reader = (await slow).body!.getReader();
  expect((await reader.read()).value).toEqual(Uint8Array.of(1));
  await vi.advanceTimersByTimeAsync(16000);
  expect(close).not.toHaveBeenCalled();
  lanes[0]!.enqueue(Uint8Array.of(2, 3));
  expect((await reader.read()).value).toEqual(Uint8Array.of(2, 3));
  await vi.advanceTimersByTimeAsync(15000);
  expect(close).toHaveBeenCalledOnce();
});

it("allows a download to take several minutes while response bytes keep arriving", async () => {
  const { get, lanes, close } = setup();
  const response = get();
  const lane = lanes[0]!;
  const prefix = lengthPrefix(3);
  await vi.advanceTimersByTimeAsync(50000);
  lane.enqueue(prefix.slice(0, 2));
  await vi.advanceTimersByTimeAsync(50000);
  expect(close).not.toHaveBeenCalled();
  lane.enqueue(prefix.slice(2));
  const reader = (await response).body!.getReader();
  for (const byte of [1, 2, 3]) {
    await vi.advanceTimersByTimeAsync(50000);
    expect(close).not.toHaveBeenCalled();
    lane.enqueue(Uint8Array.of(byte));
    expect((await reader.read()).value).toEqual(Uint8Array.of(byte));
  }
  expect((await reader.read()).done).toBe(true);
});

it("times out 90 seconds after the last byte even when the file is incomplete", async () => {
  const { get, lanes, close } = setup();
  const response = get();
  lanes[0]!.enqueue(lengthPrefix(2));
  const reader = (await response).body!.getReader();
  await vi.advanceTimersByTimeAsync(60000);
  lanes[0]!.enqueue(Uint8Array.of(1));
  await reader.read();
  await vi.advanceTimersByTimeAsync(89999);
  expect(close).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(close).toHaveBeenCalledOnce();
});

it("reserves a lane until a cancelled response is drained and preserves the next prefix", async () => {
  const { get, lanes, sent } = setup();
  const requests = Array.from({ length: LANES }, get);
  for (const lane of lanes) lane.enqueue(lengthPrefix(2));
  const bodies = await Promise.all(requests);
  const next = get();
  const cancelled = bodies[0]!.body!.cancel();
  await vi.advanceTimersByTimeAsync(10);
  expect(sent).toHaveLength(LANES);
  lanes[0]!.enqueue(Uint8Array.of(11, 12, ...lengthPrefix(1), 13));
  await cancelled;
  expect(new Uint8Array(await (await next).arrayBuffer())).toEqual(Uint8Array.of(13));
  expect(sent.at(-1)).toBe(0);
});

it("closes the session on a truncated stream instead of reusing its lane", async () => {
  const { get, lanes, close } = setup();
  lanes[0]!.enqueue(lengthPrefix(42));
  lanes[0]!.close();
  await expect((await get()).arrayBuffer()).rejects.toThrow("Incomplete file stream");
  expect(close).toHaveBeenCalledOnce();
});
