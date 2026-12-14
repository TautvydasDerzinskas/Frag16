import { describe, expect, it } from "vitest";
import {
  answer,
  contentReader,
  downloadSocket,
  gamePaths,
  httpResponse,
  type ReadGameFile,
  requestedFile,
} from "./downloads";

/** The request the engine's downloader sends (engine/common/http/net_http_xash.c). */
const request = (target: string) =>
  `GET ${target} HTTP/1.1\r\nHost: 95.215.79.189:27017\r\nUser-Agent: xash3d\r\nAccept-Encoding: gzip, deflate\r\nAccept: */*\r\n\r\n`;

/** A response as the engine reads it: its status line, its headers and its body. */
function read(response: Uint8Array) {
  const text = new TextDecoder().decode(response);
  const end = text.indexOf("\r\n\r\n");
  const [status, ...headers] = text.slice(0, end).split("\r\n");
  return { status, headers, body: response.slice(new TextEncoder().encode(text.slice(0, end + 4)).byteLength) };
}

const bytes = (text: string) => new TextEncoder().encode(text);
const files = (found: Record<string, string>): ReadGameFile => {
  return async (path) => (path in found ? bytes(found[path]!) : undefined);
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("the engine's downloads, answered from this computer", () => {
  it("reads the file a request asks for, once its head is whole", () => {
    const whole = request("/sound/weapons/sshell1.wav");
    expect(requestedFile(whole.slice(0, 20))).toBeUndefined();
    expect(requestedFile(whole)).toBe("sound/weapons/sshell1.wav");
    expect(requestedFile(request("/models/player/zombie%20source/zombie.mdl?x=1"))).toBe(
      "models/player/zombie source/zombie.mdl",
    );
  });

  it("refuses what isn't a GET of a game file", () => {
    expect(requestedFile(request("/../../etc/passwd"))).toBeNull();
    expect(requestedFile(request("/sound/%2e%2e/x.wav"))).toBeNull();
    expect(requestedFile(request("sound/x.wav"))).toBeNull();
    expect(requestedFile(request("/sound/%zz.wav"))).toBeNull();
    expect(requestedFile("POST /sound/x.wav HTTP/1.1\r\n\r\n")).toBeNull();
    // A head that never ends isn't read forever.
    expect(requestedFile(`GET /${"a".repeat(9000)}`)).toBeNull();
  });

  it("looks in Counter-Strike's folder, then Half-Life's, as the engine does", () => {
    expect(gamePaths("sound/weapons/sshell1.wav")).toEqual([
      "cstrike/sound/weapons/sshell1.wav",
      "valve/sound/weapons/sshell1.wav",
    ]);
    // A download address that ends in a game folder names it already.
    expect(gamePaths("cstrike/sound/x.wav")).toEqual(["cstrike/sound/x.wav"]);
  });

  it("answers with the file and its length, or a 404 the engine moves on from", () => {
    const found = read(httpResponse(bytes("RIFF")));
    expect(found.status).toBe("HTTP/1.1 200 OK");
    expect(found.headers).toContain("Content-Length: 4");
    expect(new TextDecoder().decode(found.body)).toBe("RIFF");
    const missing = read(httpResponse(undefined));
    expect(missing.status).toBe("HTTP/1.1 404 Not Found");
    expect(missing.headers).toContain("Content-Length: 0");
    expect(missing.body.byteLength).toBe(0);
  });

  it("gives the first copy found, and a 404 for a file this computer doesn't have", async () => {
    const both = files({ "cstrike/sound/x.wav": "ours", "valve/sound/x.wav": "valve's" });
    expect(new TextDecoder().decode(read(await answer(both, "sound/x.wav")).body)).toBe("ours");
    const valveOnly = files({ "valve/sound/x.wav": "valve's" });
    expect(new TextDecoder().decode(read(await answer(valveOnly, "sound/x.wav")).body)).toBe("valve's");
    expect(read(await answer(both, "sound/y.wav")).status).toBe("HTTP/1.1 404 Not Found");
    expect(read(await answer(both, null)).status).toBe("HTTP/1.1 404 Not Found");
    const failing: ReadGameFile = () => Promise.reject(new Error("gone"));
    expect(read(await answer(failing, "sound/x.wav")).status).toBe("HTTP/1.1 404 Not Found");
  });

  it("plays the WebSocket the engine's TCP socket opens: one request in, one response out", async () => {
    const Socket = downloadSocket(files({ "valve/sound/weapons/sshell1.wav": "shell" }));
    const socket = new Socket("ws://101.101.215.0:27017/");
    const seen: string[] = [];
    const messages: ArrayBuffer[] = [];
    socket.onopen = () => seen.push("open");
    socket.onmessage = ({ data }) => void messages.push(data!);
    socket.onclose = () => seen.push("close");
    expect(socket.readyState).toBe(socket.CONNECTING);
    await tick();
    expect(socket.readyState).toBe(socket.OPEN);
    // SOCKFS sends what the engine writes as it writes it: here an ArrayBuffer, then a view on the heap.
    const whole = bytes(request("/sound/weapons/sshell1.wav"));
    socket.send(whole.slice(0, 10).buffer);
    const heap = new Int8Array(whole.byteLength + 6);
    heap.set(whole.slice(10), 3);
    socket.send(new Int8Array(heap.buffer, 3, whole.byteLength - 10));
    await tick();
    expect(messages).toHaveLength(1);
    expect(new TextDecoder().decode(read(new Uint8Array(messages[0]!)).body)).toBe("shell");
    // One response a connection: the engine opens another for the next file.
    socket.send(whole.buffer);
    await tick();
    expect(messages).toHaveLength(1);
    socket.close();
    expect(socket.readyState).toBe(socket.CLOSED);
    expect(seen).toEqual(["open", "close"]);
  });

  it("sends nothing to a socket the engine closed before the answer came", async () => {
    const Socket = downloadSocket(files({ "cstrike/sound/x.wav": "x" }));
    const socket = new Socket("ws://101.101.215.0:27017/");
    const messages: unknown[] = [];
    socket.onmessage = (event) => void messages.push(event);
    await tick();
    socket.send(bytes(request("/sound/x.wav")));
    socket.close();
    await tick();
    expect(messages).toEqual([]);
  });

  it("reads the game's content as the game page serves it", async () => {
    const asked: string[] = [];
    const fetch = (async (url: string) => {
      asked.push(url);
      return url.endsWith("x.wav") ? new Response("x") : new Response("Not found", { status: 404 });
    }) as typeof globalThis.fetch;
    const reader = contentReader(fetch, "content/95.215.79.189_27017/");
    expect(new TextDecoder().decode(await reader("cstrike/sound/x.wav"))).toBe("x");
    expect(await reader("valve/sound/a b#.wav")).toBeUndefined();
    expect(asked).toEqual([
      "content/95.215.79.189_27017/files/cstrike/sound/x.wav",
      "content/95.215.79.189_27017/files/valve/sound/a%20b%23.wav",
    ]);
  });
});
