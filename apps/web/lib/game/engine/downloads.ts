// Emscripten's SOCKFS tries to use the browser's WebSocket constructor for the engine's TCP
// downloads. Intercept those calls in memory and answer them from the game's content reader.
// No network socket opens here. The page chooses HTTP, WebTransport streams or local files.
import { GamePath } from "@frag16/protocol";

/** Reads a file of the game's content by its game path (cstrike/… or valve/…): its bytes, or undefined without it. */
export type ReadGameFile = (path: string) => Promise<Uint8Array | undefined>;

/** The longest request read: the engine's is a few lines. */
const MAX_REQUEST = 8 * 1024;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * The file an HTTP request asks for, relative to the game folder: undefined until the request's head is whole, null
 * for one that isn't a GET of a file the game may load.
 */
export function requestedFile(head: string): string | null | undefined {
  const end = head.indexOf("\r\n\r\n");
  if (end < 0) return head.length > MAX_REQUEST ? null : undefined;
  const target = /^GET (\S+) HTTP\/1\.[01]\r\n/.exec(head)?.[1];
  if (!target?.startsWith("/")) return null;
  let path: string;
  try {
    path = decodeURIComponent(target.split(/[?#]/)[0]!.slice(1)).replace(/^servers\/\d{4,5}\//, "");
  } catch {
    return null;
  }
  return GamePath.safeParse(`cstrike/${path}`).success ? path : null;
}

/**
 * Where the engine finds `file` (relative to the game folder), first to last: cstrike/, which holds the server's own
 * files and the map pack too, then valve/. A path that names its game folder already (a download address ending in
 * /cstrike/, say) is read there.
 */
export function gamePaths(file: string): string[] {
  if (/^(cstrike|valve)\//i.test(file)) return [file];
  return [`cstrike/${file}`, `valve/${file}`];
}

/** An HTTP/1.1 response the engine's downloader reads: the file with its length, or a 404. */
export function httpResponse(body: Uint8Array | undefined): Uint8Array {
  const status = body ? "200 OK" : "404 Not Found";
  const length = body?.byteLength ?? 0;
  const head = encoder.encode(
    `HTTP/1.1 ${status}\r\nContent-Type: application/octet-stream\r\nContent-Length: ${length}\r\nConnection: close\r\n\r\n`,
  );
  const response = new Uint8Array(head.byteLength + length);
  response.set(head);
  if (body) response.set(body, head.byteLength);
  return response;
}

/** The file the engine asked for, from the first place it's found, as a response. */
export async function answer(read: ReadGameFile, file: string | null): Promise<Uint8Array> {
  if (file === null) return httpResponse(undefined);
  for (const path of gamePaths(file)) {
    const body = await read(path).catch(() => undefined);
    if (body) return httpResponse(body);
  }
  return httpResponse(undefined);
}

type Listener = ((event: { data?: ArrayBuffer }) => void) | null;

/** The parts of a WebSocket that Emscripten's SOCKFS uses. */
export type DownloadSocket = {
  readonly url: string;
  readyState: number;
  binaryType: string;
  readonly protocol: string;
  readonly CONNECTING: 0;
  readonly OPEN: 1;
  readonly CLOSING: 2;
  readonly CLOSED: 3;
  onopen: Listener;
  onmessage: Listener;
  onclose: Listener;
  onerror: Listener;
  send(data: ArrayBuffer | ArrayBufferView): void;
  close(): void;
};

/**
 * An in-memory SOCKFS adapter that answers the engine's HTTP downloads from `read`. It opens at once, reads one request, sends
 * one response and waits for the engine to close it.
 */
export function downloadSocket(read: ReadGameFile) {
  return class LocalDownloads implements DownloadSocket {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    readonly CONNECTING = 0;
    readonly OPEN = 1;
    readonly CLOSING = 2;
    readonly CLOSED = 3;
    readonly protocol = "binary";
    readyState = 0;
    binaryType = "arraybuffer";
    onopen: Listener = null;
    onmessage: Listener = null;
    onclose: Listener = null;
    onerror: Listener = null;
    private head = "";
    private answered = false;

    constructor(readonly url: string) {
      setTimeout(() => {
        if (this.readyState !== this.CONNECTING) return;
        this.readyState = this.OPEN;
        this.onopen?.({});
      });
    }

    send(data: ArrayBuffer | ArrayBufferView): void {
      if (this.readyState !== this.OPEN || this.answered) return;
      const bytes = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data);
      this.head += decoder.decode(bytes, { stream: true });
      const file = requestedFile(this.head);
      if (file === undefined) return;
      this.answered = true;
      void answer(read, file).then((response) => {
        if (this.readyState !== this.OPEN) return;
        // SOCKFS copies the message into its own queue: the response is the socket's to give away.
        this.onmessage?.({ data: response.buffer as ArrayBuffer });
      });
    }

    close(): void {
      if (this.readyState === this.CLOSED) return;
      this.readyState = this.CLOSED;
      this.onclose?.({});
    }
  };
}

/** Reads the game's content as the game page serves it, at `contentBase` (the page's content/<server>/). */
export function contentReader(fetch: (url: string) => Promise<Response>, contentBase: string): ReadGameFile {
  const base = contentBase.endsWith("/") ? contentBase : `${contentBase}/`;
  return async (path) => {
    const response = await fetch(`${base}files/${path.split("/").map(encodeURIComponent).join("/")}`);
    return response.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
  };
}

export function installDownloads(read: ReadGameFile) {
  window.WebSocket = downloadSocket(read) as unknown as typeof WebSocket;
}
