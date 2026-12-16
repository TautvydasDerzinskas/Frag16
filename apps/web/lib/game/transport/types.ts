/**
 * Carries the engine's UDP datagrams via native UDP or WebTransport.
 */
export type Transport = {
  /** Resolves when packets can flow; rejects if the connection can't be made. */
  ready: Promise<void>;
  /** Public site sessions deliver game files over the same connection. */
  fetchContent?: (url: string, init: RequestInit) => Promise<Response>;
  send(datagram: Uint8Array): void;
  onDatagram(listener: (datagram: ArrayBuffer) => void): void;
  /** Called once if the connection drops after it was ready. */
  onClose(listener: (reason: string) => void): void;
  close(): void;
};
