"use client";

// Development-only engine spike. Boots the WebAssembly engine with game files from the local
// dev-content server, starts a map with the in-browser server module (no network), and records
// every file the engine opens. The record becomes the include list for the pack builder.
import { useEffect, useRef, useState } from "react";
import type { Xash3D as Engine } from "xash3d-fwgs";
import css from "./EngineSpike.module.scss";

type Entry = { p: string; s: number; url?: string };
type Index = { map: string; sky: string | null; wads: string[]; total: number; files: Entry[] };
type SpikeHandle = { saveLog: () => Promise<void>; opened: () => number; engine: Engine };

declare global {
  interface Window {
    __spike?: SpikeHandle;
  }
}

// The engine can boot only once per page load, and React runs effects twice in development.
let started = false;

const mb = (n: number) => (n / 1048576).toFixed(1);
const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

// Emscripten throws plain objects (ExitStatus has name, message and status), so String() alone gives "[object Object]".
function describe(e: unknown): string {
  if (e instanceof Error) return `${e.name}: ${e.message}`;
  if (e && typeof e === "object") {
    const o = e as { name?: unknown; message?: unknown; status?: unknown };
    const parts = [o.name, o.message, o.status !== undefined ? `status ${String(o.status)}` : undefined].filter(
      (v) => v !== undefined && v !== "",
    );
    return parts.length ? parts.map(String).join(", ") : JSON.stringify(e);
  }
  return String(e);
}

type Props = {
  base: string;
  map: string;
  /** Boot with no game files (checks the engine alone). */
  noFiles?: boolean;
  /** Skip recording opened files. */
  noTrace?: boolean;
  /** Boot to the menu without starting a map. */
  noMap?: boolean;
  /** Wait this long after main() before starting the map. */
  mapDelayMs?: number;
  /** Join the real server behind this dev bridge (WebSocket URL) instead of starting a local map. */
  bridge?: string;
};

// The client connects to this made-up address; the bridge carries every packet to the one real server
// behind it, and replies are presented as coming from here so the client accepts them.
const SERVER_IP: [number, number, number, number] = [10, 0, 0, 1];
const SERVER_PORT = 27015;

export function EngineSpike({
  base,
  map,
  noFiles = false,
  noTrace = false,
  noMap = false,
  mapDelayMs = 0,
  bridge,
}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const opened = useRef(new Map<string, number>());
  const missing = useRef(new Set<string>());
  const [status, setStatus] = useState("Starting");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (started || !canvas.current) return;
    started = true;
    const el = canvas.current;
    const t0 = performance.now();

    const logName = bridge ? `${map}-online` : map;

    async function saveLog() {
      const body = {
        map,
        savedAt: new Date().toISOString(),
        opened: [...opened.current.entries()].sort((a, b) => a[1] - b[1]).map(([p]) => p),
        missing: [...missing.current].sort(),
      };
      const res = await fetch(`${base}/log/${logName}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setStatus(
        res.ok
          ? `Saved log: ${body.opened.length} files opened, ${body.missing.length} not found`
          : `Saving failed: HTTP ${res.status}`,
      );
    }

    (async () => {
      const { Xash3D } = await import("xash3d-fwgs");
      const { GameNet } = await import("@/lib/game/engine/net");
      const cs = `${base}/cs16/dlls/cs_emscripten_wasm32.wasm`;
      const fsLib = `${base}/engine/filesystem_stdio.wasm`;
      const x = new Xash3D({
        canvas: el,
        arguments: ["-windowed", "-game", "cstrike", "-dev", "2", "-log"],
        libraries: {
          xash: `${base}/engine/xash.wasm`,
          filesystem: fsLib,
          menu: `${base}/cs16/cl_dlls/menu_emscripten_wasm32.wasm`,
          client: `${base}/cs16/cl_dlls/client_emscripten_wasm32.wasm`,
          // The wrapper always preloads this slot as dlls/hl_emscripten_wasm32.wasm. CS is preloaded below under
          // the name the engine opens, so this slot gets the small filesystem module rather than a second CS copy.
          server: fsLib,
          render: { gl4es: `${base}/engine/libref_webgl2.wasm` },
        },
        // The engine turns liblist.gam's `gamedll_linux "dlls/cs.so"` into dlls/cs_emscripten_wasm32.so (engine 1.2.1;
        // 1.2.2 asks for .wasm) and dlopens it inside main(), where it can't fetch, so it has to be preloaded here.
        dynamicLibraries: ["dlls/cs_emscripten_wasm32.so", "/rwdir/filesystem_stdio.wasm"],
        filesMap: {
          "dlls/cs_emscripten_wasm32.so": cs,
          "dlls/hl_emscripten_wasm32.so": cs,
          "/rwdir/filesystem_stdio.wasm": fsLib,
        },
        module: {
          // The glue sends engine output straight to console.log; these hooks only see exits and aborts.
          onAbort: (what: unknown) => console.error("[spike] engine aborted:", describe(what)),
          onExit: (code: number) => console.warn("[spike] engine exited with code", code),
        },
      });
      if (bridge) {
        const ws = new WebSocket(bridge);
        ws.binaryType = "arraybuffer";
        const waiting: Uint8Array<ArrayBuffer>[] = [];
        const net = new GameNet({
          // `data` is a view into engine memory (a plain ArrayBuffer: this build has no threads), so it is
          // copied if it has to wait for the socket. send() copies it straight away otherwise.
          sendto: ({ data }) =>
            ws.readyState === WebSocket.OPEN
              ? ws.send(data as Int8Array<ArrayBuffer>)
              : waiting.push(new Uint8Array(data)),
        });
        ws.onopen = () => waiting.splice(0).forEach((d) => ws.send(d));
        ws.onmessage = (ev: MessageEvent<ArrayBuffer>) => net.deliver(ev.data, { ip: SERVER_IP, port: SERVER_PORT });
        ws.onclose = () => console.warn("[spike] bridge closed");
        x.net = net;
      }
      const phase = (name: string) => {
        const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
        console.log(
          `[spike] ${name} at ${((performance.now() - t0) / 1000).toFixed(1)} s${heap ? `, JS heap ${mb(heap.usedJSHeapSize)} MB` : ""}`,
        );
      };

      setStatus("Starting the engine");
      const [index] = await Promise.all([
        fetch(`${base}/data/index.json?map=${map}`).then((r) => r.json() as Promise<Index>),
        x.init(),
      ]);
      phase("engine initialised");

      // Write each file into the engine's memory file system as it arrives, so the page never
      // holds a second copy of the game data.
      const FS = x.em!.FS;
      // Two extras packs ship with our builds, not with the game: the engine's (menu images) and the client's.
      const extras: Entry[] = [
        { p: "valve/extras.pk3", s: 1488559, url: `${base}/engine/valve/extras.pk3` },
        { p: "cstrike/extras.pk3", s: 25111596, url: `${base}/cs16/extras.pk3` },
      ];
      const queue: Entry[] = noFiles ? [] : [...index.files, ...extras];
      const total = queue.reduce((n, f) => n + f.s, 0);
      let bytes = 0;
      let count = 0;

      async function worker() {
        for (let f = queue.shift(); f; f = queue.shift()) {
          const res = await fetch(f.url ?? `${base}/data/${encodePath(f.p)}`);
          if (!res.ok) throw new Error(`${f.p}: HTTP ${res.status}`);
          const data = new Uint8Array(await res.arrayBuffer());
          const full = `/rodir/${f.p}`;
          FS.mkdirTree(full.slice(0, full.lastIndexOf("/")));
          FS.writeFile(full, data);
          bytes += data.length;
          if (++count % 100 === 0) setStatus(`Downloading ${mb(bytes)} of ${mb(total)} MB`);
        }
      }
      await Promise.all(Array.from({ length: 12 }, worker));
      phase(`downloaded ${count} files, ${mb(bytes)} MB`);

      // Record every file the engine opens, and every path it looks for but can't find.
      const open = FS.open.bind(FS) as (path: string, flags: unknown, mode?: unknown) => { path?: string };
      let order = 0;
      if (!noTrace)
        (FS as unknown as { open: typeof open }).open = (path, flags, mode) => {
          try {
            const stream = open(path, flags, mode);
            const key = stream.path ?? path;
            if (!opened.current.has(key)) opened.current.set(key, order++);
            return stream;
          } catch (e) {
            if (typeof path === "string") missing.current.add(path);
            throw e;
          }
        };

      phase("files written");
      FS.chdir("/rodir");
      x.main();
      phase("main started");
      if (bridge) {
        x.Cmd_ExecuteString(`name "Guest${String(Math.floor(1000 + Math.random() * 9000))}"`);
        x.Cmd_ExecuteString(`connect ${SERVER_IP.join(".")}:${SERVER_PORT}`);
        phase("connect sent");
      } else if (!noMap) {
        if (mapDelayMs) await new Promise((r) => setTimeout(r, mapDelayMs));
        x.Cmd_ExecuteString(`map ${map}`);
        phase("map command sent");
      }
      window.__spike = { saveLog, opened: () => opened.current.size, engine: x };
      setStatus(
        `Running ${map}: ${index.files.length + 2} files, ${mb(bytes)} MB in ${((performance.now() - t0) / 1000).toFixed(1)} s`,
      );
      setReady(true);
    })().catch((e: unknown) => {
      console.error("[spike] failed:", describe(e));
      setStatus(`Failed: ${describe(e)}`);
    });
  }, [base, map, noFiles, noTrace, noMap, mapDelayMs, bridge]);

  return (
    <div className={css.spike}>
      <canvas ref={canvas} id="canvas" tabIndex={0} onContextMenu={(e) => e.preventDefault()} />
      <div className={css.bar} data-spike-status>
        <b>Engine spike</b>
        <span>{status}</span>
        {ready && (
          <button type="button" className="btn raised" onClick={() => window.__spike?.saveLog()}>
            Save file log
          </button>
        )}
      </div>
    </div>
  );
}
