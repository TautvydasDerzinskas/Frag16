// Joining a server, start to finish: manifest, files from the device or the network, engine start,
// connection. Reports progress per loading stage for the loading screen.
import { ContentManifest, type EngineModuleName, engineModules } from "@outpost/protocol";
import { download } from "./content/download";
import { type Item, planJoin, type Stage, stages } from "./content/plan";
import { keepOnDevice, openStore } from "./content/store";
import {
  bootEngine,
  type Booted,
  describe,
  type Engine,
  type EngineFS,
  stopEngine,
  writeGameFile,
} from "./engine/boot";
import { classify } from "./engine/console";
import { JoinWatch, type JoinStep } from "./engine/joinWatch";
import { ResourceCheck } from "./engine/resourceCheck";
import { joinCommands } from "./engine/startup";
import { GameNet } from "./engine/net";
import type { Transport } from "./transport/types";

export type JoinStatus = {
  /** The first stage not finished yet, or "playing". */
  stage: Stage | "playing";
  /** How far along each stage is, 0 to 1. Stages overlap: game files download while the engine starts. */
  progress: Record<Stage, number>;
  /** Bytes fetched from the network so far, and in total (files already on the device don't count). */
  downloaded: number;
  toDownload: number;
  /** One short line about what is happening. */
  detail: string;
};

export type JoinOptions = {
  canvas: HTMLCanvasElement;
  /** Base URL of the content protocol (manifest.json, engine/, files/, custom/). */
  contentBase: string;
  map: string;
  transport: Transport;
  /** In-game name: the account's nick or a guest name, already validated. */
  name: string;
  /** This browser's secret for the server's admin plugin (lib/game/adminKey). */
  adminKey?: string;
  signal: AbortSignal;
  onStatus: (status: JoinStatus) => void;
  /** The game ended after it was running: kicked, disconnected or crashed. */
  onEnd: (reason: string) => void;
  onLine?: (line: string) => void;
  /** The engine started and hasn't connected yet: the moment to hook its HUD messages (see lib/game/match). */
  onStarted?: (booted: Booted) => void;
};

/** The address the engine connects to; the transport carries every packet to the one real server behind it. */
const SERVER = { ip: [10, 0, 0, 1] as [number, number, number, number], port: 27015 };

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  promise.catch(() => {});
  return { promise, resolve, reject };
}

export async function joinServer(opts: JoinOptions): Promise<Engine> {
  const { signal } = opts;
  const status: JoinStatus = {
    stage: "engine",
    progress: { engine: 0, files: 0, map: 0, connect: 0 },
    downloaded: 0,
    toDownload: 0,
    detail: "Checking game files",
  };
  const emit = () => {
    status.stage = stages.find((s) => status.progress[s] < 1) ?? "playing";
    opts.onStatus({ ...status, progress: { ...status.progress } });
  };
  emit();

  const base = opts.contentBase.endsWith("/") ? opts.contentBase : opts.contentBase + "/";
  const res = await fetch(`${base}manifest.json?map=${encodeURIComponent(opts.map)}`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error(`The server's file list didn't load (HTTP ${res.status}).`);
  const manifest = ContentManifest.parse(await res.json());
  const store = await openStore();
  void keepOnDevice();
  const plan = planJoin(manifest, await store.hashes());
  status.toDownload = plan.items.reduce((n, i) => n + (i.cached ? 0 : i.size), 0);
  status.detail = status.toDownload ? "Downloading game files" : "Loading game files from this device";
  emit();

  // The engine stage is 85% module bytes and 15% start-up.
  const done = { engine: 0, files: 0, map: 0 };
  const onBytes = (item: Item, n: number) => {
    done[item.stage] += n;
    if (!item.cached) status.downloaded += n;
    const total = plan.bytes[item.stage].total || 1;
    status.progress[item.stage] = item.stage === "engine" ? 0.85 * (done.engine / total) : done[item.stage] / total;
    if (item.stage !== "engine" && status.progress[item.stage] >= 1) status.progress[item.stage] = 0.999;
    emit();
  };

  let running: Engine | undefined;
  let fatal: string | undefined;
  const failures = deferred<never>();
  const fail = (message: string) => {
    if (fatal) return;
    fatal = message;
    failures.reject(new Error(message));
    if (status.stage === "playing") {
      stopEngine(running);
      opts.onEnd(message);
    }
  };

  // A file the server precaches that the engine can neither find nor download sends its resource check into a
  // synchronous loop that leaks memory until it aborts. cl_allowdownload 1 (below) avoids it; this names the files.
  const resources = new ResourceCheck();
  let loopReason: string | undefined;
  // A join gives up after a while without progress (connected, map loading, a file arriving): see JoinWatch.
  const join = new JoinWatch(Date.now());
  const progressed = (step: JoinStep, connect: number, detail?: string) => {
    join.progress(step, Date.now());
    status.progress.connect = Math.max(status.progress.connect, connect);
    if (detail) status.detail = detail;
    emit();
  };
  // The engine reports some errors with alert(), which would block the page.
  const alert = window.alert;
  window.alert = (message?: unknown) => fail(String(message ?? "The game engine stopped."));
  signal.addEventListener(
    "abort",
    () => {
      window.alert = alert;
    },
    { once: true },
  );

  const connect = { connected: deferred<void>(), ingame: deferred<void>() };
  const onLine = (line: string) => {
    opts.onLine?.(line);
    const event = classify(line);
    if (!event) return;
    if (event.kind === "error") fail(event.message);
    else if (event.kind === "disconnected") {
      if (status.stage === "playing") opts.onEnd(event.reason);
      else fail(event.reason);
    } else if (event.kind === "connected") {
      progressed("connected", 0.35, "Connected, loading the map");
      connect.connected.resolve();
    } else if (event.kind === "loading") progressed("loading", 0.6);
    else if (event.kind === "ingame") connect.ingame.resolve();
    else if (event.kind === "missing") resources.missingFile(event.name);
    else if (event.kind === "downloaded") progressed("downloaded", 0.5, `Getting ${event.name} from the server`);
    else if (event.kind === "verifying") {
      progressed("verifying", 0.4, "Checking the server's files");
      // The loop can't be interrupted from here (throwing or re-entering the engine doesn't end it), so the reason
      // is kept for when the engine aborts, instead of its bare "Aborted(OOM)".
      const verdict = resources.pass(Date.now());
      if (verdict.kind === "stop") loopReason ??= verdict.reason;
    }
  };

  // The engine takes its network layer when it starts, so packets are wired up before the boot.
  const net = new GameNet({
    sendto: ({ data }) => opts.transport.send(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)),
  });
  opts.transport.onDatagram((d) => net.deliver(d, SERVER));
  opts.transport.onClose((reason) => (status.stage === "playing" ? opts.onEnd(reason) : fail(reason)));

  const modules: Partial<Record<EngineModuleName, Uint8Array>> = {};
  const fsReady = deferred<EngineFS>();
  let booting: Promise<Booted> | undefined;
  const boot = () => {
    booting = bootEngine({
      canvas: opts.canvas,
      modules: modules as Record<EngineModuleName, Uint8Array>,
      net,
      onLine,
      onFatal: (message) => fail(loopReason ?? message),
    });
    booting.then(({ engine }) => {
      running = engine;
      status.progress.engine = 1;
      emit();
      fsReady.resolve(engine.em!.FS);
    }, fsReady.reject);
  };

  await Promise.race([
    download(plan.items, {
      base,
      store,
      signal,
      onBytes,
      onItem: async (item, data) => {
        if (item.target.kind === "module") {
          modules[item.target.name] = data;
          if (engineModules.every((n) => modules[n])) boot();
          return;
        }
        writeGameFile(await fsReady.promise, item.target.path, data);
      },
    }),
    failures.promise,
  ]);
  for (const s of ["files", "map"] as const) status.progress[s] = 1;
  if (!booting) throw new Error("The engine modules didn't load.");
  const booted = await Promise.race([booting, failures.promise]);
  const { engine } = booted;
  signal.throwIfAborted();

  status.detail = "Connecting to the server";
  emit();
  await Promise.race([opts.transport.ready, failures.promise]);
  engine.em!.FS.chdir("/rodir");
  engine.main();
  try {
    opts.onStarted?.(booted);
  } catch (error) {
    // The in-game screens are extras: without them the engine's own HUD still works.
    console.warn("[game] in-game screens are off:", error);
  }
  for (const command of joinCommands(
    opts.name,
    `${SERVER.ip.join(".")}:${SERVER.port}`,
    window.devicePixelRatio,
    opts.adminKey,
  ))
    engine.Cmd_ExecuteString(command);
  progressed("connect", 0.1);

  let watch: ReturnType<typeof setInterval> | undefined;
  const stalled = new Promise<never>((_, reject) => {
    watch = setInterval(() => {
      if (join.stalled(Date.now())) reject(new Error("The server stopped answering while we were joining."));
    }, 1000);
  });
  try {
    await Promise.race([connect.ingame.promise, failures.promise, stalled]);
  } catch (error) {
    stopEngine(engine);
    throw error;
  } finally {
    clearInterval(watch);
  }
  status.progress.connect = 1;
  status.detail = "In game";
  emit();
  return engine;
}

export { describe };
