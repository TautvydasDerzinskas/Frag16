// Dev-only client. Use the real browser engine's join, download and integrity checks.
import { joinServer } from "../../../apps/web/lib/game/session";
import type { Builds } from "../../../apps/web/lib/game/content/plan";
import type { FrameCounter } from "../../../apps/web/lib/game/engine/frames";
import { contentReader, downloadSocket } from "../../../apps/client/src/renderer/downloads";
import { PlayServer } from "../../../apps/browser-client/src/contract";
import { connect } from "../../../apps/browser-client/src/page/transport";

declare const FRAG16_BUILDS: Omit<Builds, "base">;
const nativeFetch = window.fetch.bind(window);
const params = new URLSearchParams(location.search);
const port = params.has("docker") ? 27117 : 27116;
const browser = navigator.userAgent.includes("Firefox")
  ? "Firefox"
  : navigator.userAgent.includes("Chrome")
    ? "Chrome"
    : "Safari";
function report(message: string) {
  const text = browser + " " + port + " " + message;
  document.querySelector("pre")!.textContent = text;
  console.log(text);
  return nativeFetch("/log", { method: "POST", body: text, keepalive: true });
}
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function run() {
  const { fingerprints } = (await (await nativeFetch(params.has("docker") ? "/docker" : "/local")).json()) as {
    fingerprints: string[];
  };
  const base = `https://127.0.0.1:${port}/servers/27115/`;
  if (params.has("verify")) {
    const rejected = await connect({ base, fingerprints: ["0".repeat(64)] }).link.ready.then(
      () => {
        return false;
      },
      () => true,
    );
    if (!rejected) throw Error("The browser accepted the wrong certificate");
    await report("Wrong fingerprint rejected");
  }
  report("connecting");
  const { link, get, stats } = connect({ base, fingerprints });
  await link.ready;
  report("connected");
  window.addEventListener("pagehide", () => link.close(), { once: true });
  const server = PlayServer.parse(await (await get(base + "server.json")).json());
  report("map " + server.map);
  window.WebSocket = downloadSocket(contentReader(get, base + "content/")) as unknown as typeof WebSocket;
  const abort = new AbortController();
  let frames: FrameCounter | undefined;
  let previous = "";
  let ended = false;
  const engine = await joinServer({
    // Exercise every download even on a browser that previously joined this map.
    store: async () => ({ hashes: async () => new Set<string>(), get: async () => undefined, put: async () => {} }),
    canvas: document.querySelector("canvas")!,
    contentBase: base + "content/",
    transport: link,
    map: server.map,
    setup: Promise.resolve({ name: "WT" + browser }),
    signal: abort.signal,
    builds: { base: location.origin + "/build/", ...FRAG16_BUILDS },
    onStatus(status) {
      if (status.detail !== previous) {
        previous = status.detail;
        report(previous + " " + status.downloaded + "/" + status.toDownload);
      }
    },
    onLine: (line) => console.debug(line),
    onStarted: (boot) => {
      frames = boot.frames;
    },
    onEnd: (reason) => {
      ended = true;
      report("FAIL " + reason);
    },
  });

  const before = { ...stats };
  await delay(800);
  engine.Cmd_ExecuteString("jointeam 5");
  await delay(400);
  engine.Cmd_ExecuteString("joinclass 5");
  await delay(3200);
  const fps = frames?.fps(performance.now()) ?? 0;
  if (ended) return;
  const playing = fps > 0 && stats.received > before.received && stats.sent > before.sent;
  await report((playing ? "PASS " : "FAIL ") + JSON.stringify({ ...stats, fps }));
  if (params.has("auto")) {
    abort.abort();
    link.close();
    window.location.replace("/done");
  }
}
const deadline = setTimeout(() => {
  void report("FAIL timed out");
  if (params.has("auto")) location.replace("/done");
}, 180000);
run()
  .catch((error) => report("FAIL " + String(error)))
  .finally(() => clearTimeout(deadline));
