import { fileReader, fileRequest, LANES, lengthPrefix, MISSING, requestReceiver } from "./webFiles";
import { expect, it } from "vitest";
import { assembler, fragments } from "./webPackets";

it.each([1, 1000, 1001, 1400, 65507])("delivers %i bytes whole across reordered datagrams", (size) => {
  const packet = Uint8Array.from({ length: size }, (_, i) => i % 251);
  const parts = fragments(packet, 65536).toReversed();
  const take = assembler();
  expect(parts.every((part) => part.length <= 1004)).toBe(true);
  for (const part of parts.slice(0, -1)) expect(take(part)).toBeUndefined();
  expect(take(parts.at(-1)!)).toEqual(packet);
});
it("drops malformed, stale and incomplete packets without blocking newer ones", () => {
  const take = assembler();
  const [a, b] = fragments(new Uint8Array(1500), 12);
  expect(take(a!, 0)).toBeUndefined();
  expect(take(a!, 1)).toBeUndefined();
  expect(take(new Uint8Array([0, 12, 1, 1, 0]), 2)).toBeUndefined();
  expect(take(b!, 1001)).toBeUndefined();
  expect(take(fragments(new Uint8Array([9]), 13)[0]!)).toEqual(new Uint8Array([9]));
  expect(fragments(new Uint8Array(65508), 0)).toEqual([]);
});

it("matches each request once on its stream despite retries and reordering", () => {
  const receive = requestReceiver();
  const first = fileRequest(1, 0, "server.json");
  const second = fileRequest(1, 1, "content/manifest.json?map=de_dust2");
  expect(receive(second)).toBeUndefined();
  expect(receive(first)).toEqual({ index: 1, path: "server.json" });
  expect(receive(first)).toBeUndefined();
  expect(receive(fileRequest(0, 0, "server.json"))).toEqual({ index: 0, path: "server.json" });
  expect(receive(second)).toEqual({ index: 1, path: "content/manifest.json?map=de_dust2" });
  expect(receive(fileRequest(LANES, 0, "server.json"))).toBeUndefined();
  expect(receive(fragments(new Uint8Array([9]), 0)[0]!)).toBeUndefined();
  expect(assembler()(first)).toBeUndefined();
});

it("reads adjacent stream responses across arbitrary boundaries, including missing and truncated files", async () => {
  const wire = Uint8Array.from([
    ...lengthPrefix(MISSING),
    ...lengthPrefix(0),
    ...lengthPrefix(3),
    1,
    2,
    3,
    ...lengthPrefix(4),
    5,
  ]);
  const read = fileReader(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(wire.slice(0, 2));
        controller.enqueue(wire.slice(2, 13));
        controller.enqueue(wire.slice(13));
        controller.close();
      },
    }),
  );
  expect(await read.size()).toBe(MISSING);
  expect(await read.bytes(await read.size())).toEqual(new Uint8Array());
  expect(await read.bytes(await read.size())).toEqual(new Uint8Array([1, 2, 3]));
  await expect(read.bytes(await read.size())).rejects.toThrow("Incomplete");
});
