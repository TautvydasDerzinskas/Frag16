/**
 * Carries the engine's UDP datagrams to one game server and back: a WebSocket to the dev bridge now,
 * a WebRTC data channel to the host's bridge later (docs/game-client.md).
 */
export type Transport = {
  /** Resolves when packets can flow; rejects if the connection can't be made. */
  ready: Promise<void>;
  send(datagram: Uint8Array): void;
  onDatagram(listener: (datagram: ArrayBuffer) => void): void;
  /** Called once if the connection drops after it was ready. */
  onClose(listener: (reason: string) => void): void;
  close(): void;
};
