// The server opens a pool of unidirectional streams. Each carries one request at a time.
// A four-byte network-order length prefixes responses, including empty files.
export const LANES = 8;
export const MISSING = 0xffffffff;
/** Only actual transfer progress extends the timeout. Retries must not keep a stalled peer alive. */
export function transferTimer(expired: () => void, idleMs = 90_000) {
  let timer = setTimeout(expired, idleMs);
  let stopped = false;
  return {
    progress() {
      if (stopped) return;
      clearTimeout(timer);
      timer = setTimeout(expired, idleMs);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

export function lengthPrefix(size: number) {
  const view = new DataView(new ArrayBuffer(4));
  view.setUint32(0, size);
  return new Uint8Array(view.buffer);
}

export function fileReader(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  let pending: Uint8Array = new Uint8Array();
  // Return available bytes immediately, leaving any part of the next response in the reader.
  async function chunk(limit: number) {
    while (!pending.length) {
      const part = await reader.read();
      if (part.done) throw Error("Incomplete file stream");
      pending = part.value;
    }
    const result = pending.subarray(0, limit);
    pending = pending.subarray(result.length);
    return result;
  }
  async function bytes(length: number, progress?: () => void) {
    const data = new Uint8Array(length);
    let at = 0;
    while (at < length) {
      const part = await chunk(length - at);
      progress?.();
      data.set(part, at);
      at += part.length;
    }
    return data;
  }
  async function size(progress?: () => void) {
    return new DataView((await bytes(4, progress)).buffer).getUint32(0);
  }
  return { bytes, chunk, size };
}

// A zero fragment count distinguishes a file request from a game datagram.
// The client retries the same sequence until it receives a reliable reply.
export function fileRequest(index: number, sequence: number, path: string) {
  const payload = new TextEncoder().encode(path);
  if (!payload.length || payload.length > 1000) throw Error("Invalid file path");
  const packet = new Uint8Array(4 + payload.length);
  packet.set([sequence >>> 8, sequence, index, 0]);
  packet.set(payload, 4);
  return packet;
}

export function requestReceiver() {
  const expected = new Uint16Array(LANES);
  return (data: Uint8Array) => {
    if (data.length <= 4 || data.length > 1004 || data[3] !== 0) return;
    const index = data[2]!;
    const sequence = (data[0]! << 8) | data[1]!;
    if (expected[index] !== sequence) return;
    expected[index] = sequence + 1;
    return { index, path: new TextDecoder().decode(data.subarray(4)) };
  };
}
