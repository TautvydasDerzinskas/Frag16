// Tells when the engine leaves the server during a match, whatever made it leave. The console lines say why for a kick
// or a server that stops answering (engine/console), but some ways out print nothing we read: a server dropping the
// player without a message, say. The engine then leaves without a word and, in developer mode (which the join needs),
// opens its console over the game. Every way out goes through CL_Disconnect, which first sends the server the string
// command "disconnect", three times; this watches the engine's packets for it. A map change goes through it too: the
// server asks the engine to reconnect, and the engine drops the connection and prints "reconnecting..." in the same
// frame (CL_Reconnect_f), then asks the server for a challenge in the next frame, outside the connection.

/** The client's string command message, clc_stringcmd (Xash3D FWGS, common/protocol.h). */
const CLC_STRINGCMD = 3;

/** What CL_SendDisconnectMessage sends: clc_stringcmd, then "disconnect" and the string's ending zero. */
const DISCONNECT = Uint8Array.from([CLC_STRINGCMD, ...new TextEncoder().encode("disconnect"), 0]);

/** The byte at bit `bit` of a packet. The engine packs a packet's bits from the low end of each byte (net_buffer.c). */
function byteAt(packet: Uint8Array, bit: number): number {
  const index = bit >> 3;
  return (((packet[index] ?? 0) | ((packet[index + 1] ?? 0) << 8)) >> (bit & 7)) & 0xff;
}

/** Whether a packet is outside the connection: four 0xff bytes, then a request (a challenge, a connect). */
export function connectionless(packet: Uint8Array): boolean {
  return packet.length >= 4 && packet[0] === 0xff && packet[1] === 0xff && packet[2] === 0xff && packet[3] === 0xff;
}

/**
 * Whether a packet from the engine to the server carries its disconnect. A netchan packet's messages follow its header
 * bit by bit, so the disconnect can start at any bit, not only at a byte. Packets outside the connection never carry it.
 */
export function carriesDisconnect(packet: Uint8Array): boolean {
  if (packet.length < DISCONNECT.length || connectionless(packet)) return false;
  const lastBit = (packet.length - DISCONNECT.length) * 8;
  for (let bit = 0; bit <= lastBit; bit++) {
    let matched = 0;
    while (matched < DISCONNECT.length && byteAt(packet, bit + matched * 8) === DISCONNECT[matched]) matched++;
    if (matched === DISCONNECT.length) return true;
  }
  return false;
}

/** How long the engine gets to show it is reconnecting: a frame of its own even at 20 frames a second. */
export const RECONNECT_GRACE_MS = 80;

/**
 * Runs `callback` once the engine has had RECONNECT_GRACE_MS to run, counted in the page's frames: those stop while the
 * tab is hidden, and the engine's frames with them (or slow to one a second), so the wait holds there too.
 */
export function afterGrace(callback: () => void): void {
  const start = performance.now();
  const step = (now: number) => (now - start >= RECONNECT_GRACE_MS ? callback() : requestAnimationFrame(step));
  requestAnimationFrame(step);
}

/**
 * Calls `onLeft` when the engine has left the server: it sent its disconnect, and in the grace that follows didn't say
 * it was reconnecting or ask the server for a challenge again. The line alone would do, as the engine prints it in the
 * same call from the page as it sends the packet; the challenge holds even if the line came late. Meanwhile the engine
 * may draw its console for a few frames, so only a silent drop shows it: a kick, or a server that stops answering,
 * says so first and ends at once (engine/console).
 */
export class LeaveWatch {
  private readonly onLeft: () => void;
  private readonly defer: (callback: () => void) => void;
  private pending = false;
  private reconnecting = false;

  constructor(onLeft: () => void, defer: (callback: () => void) => void = afterGrace) {
    this.onLeft = onLeft;
    this.defer = defer;
  }

  /** A packet the engine sent to the server. */
  sent(packet: Uint8Array): void {
    if (connectionless(packet)) return this.reconnect();
    if (this.pending || !carriesDisconnect(packet)) return;
    this.pending = true;
    this.defer(() => {
      const reconnecting = this.reconnecting;
      this.pending = false;
      this.reconnecting = false;
      if (!reconnecting) this.onLeft();
    });
  }

  /** The engine is reconnecting: the disconnect it just sent is a map change's. */
  reconnect(): void {
    if (this.pending) this.reconnecting = true;
  }
}
