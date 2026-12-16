// Fixed size fragments fit the minimum QUIC path MTU. A lost fragment drops only that game packet.
const CHUNK = 1000;
const MAX = 65507;

export function fragments(packet: Uint8Array, id: number) {
  const count = Math.ceil(packet.length / CHUNK);
  if (!count || packet.length > MAX) return [];
  return Array.from({ length: count }, (_, index) => {
    const part = packet.subarray(index * CHUNK, (index + 1) * CHUNK);
    const out = new Uint8Array(4 + part.length);
    out.set([id >>> 8, id, index, count]);
    out.set(part, 4);
    return out;
  });
}

export function assembler() {
  const pending = new Map<number, { parts: Map<number, Uint8Array>; count: number; start: number }>();
  return (data: Uint8Array, now = performance.now()): Uint8Array | undefined => {
    if (data.length <= 4 || data.length > CHUNK + 4) return;
    const id = (data[0]! << 8) | data[1]!;
    const index = data[2]!;
    const count = data[3]!;
    if (index >= count || count > Math.ceil(MAX / CHUNK) || index * CHUNK + data.length - 4 > MAX) return;
    if (index < count - 1 && data.length !== CHUNK + 4) return;
    if (count === 1) return data.subarray(4);
    for (const [key, state] of pending) {
      if (now - state.start > 1000) pending.delete(key);
    }
    const state = pending.get(id) ?? { parts: new Map<number, Uint8Array>(), count, start: now };
    if (state.count !== count || state.parts.has(index)) return;
    state.parts.set(index, data.subarray(4));
    if (state.parts.size !== count) {
      pending.set(id, state);
      if (pending.size > 32) pending.delete(pending.keys().next().value!);
      return;
    }
    pending.delete(id);
    const packet = new Uint8Array((count - 1) * CHUNK + state.parts.get(count - 1)!.length);
    for (const [i, part] of state.parts) packet.set(part, i * CHUNK);
    return packet;
  };
}
