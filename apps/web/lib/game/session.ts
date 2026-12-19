// Joining a server, start to finish: manifest, files from the device or the network, engine start,
// connection. Reports progress per loading stage for the loading screen. A full server leaves the engine up, so the
// player can keep trying in it (ServerFull).
import { GameManifest, ContentManifest, type EngineModuleName, engineModules } from "@frag16/protocol";
import { download } from "./content/download";
import { type Builds, type Item, missingFiles, planJoin, type Stage, stages } from "./content/plan";
import { type ContentStore, keepOnDevice, openStore } from "./content/store";
import {
  bootEngine,
  type Booted,
  describe,
  type Engine,
  type EngineFS,
  stopEngine,
  writeGameFile,
} from "./engine/boot";
import { classify, describeRejection, type Rejection } from "./engine/console";
import { JoinWatch, type JoinStep } from "./engine/joinWatch";
import { LeaveWatch } from "./engine/leaving";
import { watchMapLoads } from "./engine/mapLoads";
import { ResourceCheck } from "./engine/resourceCheck";
import type { Display } from "./engine/display";
import { hudScale, joinCommands } from "./engine/startup";
import { hudSize } from "./hudSize";
import { mapCommands } from "./mapSettings";
import { liveCommands, type Picture } from "./setup/picture";
import { GameNet } from "./engine/net";
import { waitForRotation } from "./mapChange";
import { type SlotCount, waitForSlot, type WaitStatus } from "./slotWait";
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
  /**
   * Who joins and how the game is set up. Downloads start at once; the engine starts once this is known, since its
   * resolution is set as it starts. The play page joins on its setup window's Play, so this waits only for the spray.
   */
  setup: Promise<JoinSetup>;
  /** This browser's secret for the server's admin plugin (lib/game/adminKey). */
  adminKey?: string;
  /**
   * Where game files are kept between joins, by hash: the browser's Cache Storage unless given (content/store).
   * Frag16's game client keeps them on disk itself, so it passes a store that reads them from there.
   */
  store?: () => Promise<ContentStore>;
  /** The engine and its packs from the page's own build, not the content host (content/plan Builds). */
  builds?: Builds;
  signal: AbortSignal;
  onStatus: (status: JoinStatus) => void;
  /**
   * The game ended after it was running, for `reason`: kicked, disconnected or crashed. Called once: as the engine
   * leaves when it says why (a kick, a server that stops answering), a few frames later when it leaves without a word
   * (engine/leaving); not once `signal` has aborted.
   */
  onEnd: (reason: string) => void;
  /**
   * The server changed map mid-match (MapChangeStep). The next map's load is reported through onStatus as a join's,
   * from the connect stage on. A change that stalls, is turned down or drops ends the match (onEnd).
   */
  onMapChange?: (step: MapChangeStep, target?: string) => void;
  /** A live probe of this server, to confirm a scheduled change before reconnecting. */
  look?: (signal: AbortSignal) => Promise<SlotCount | null>;
  onLine?: (line: string) => void;
  /** The engine started and hasn't connected yet: the moment to hook its HUD messages (see lib/game/match). */
  onStarted?: (booted: Booted, rotate: (map: string) => void) => void;
};

export type JoinSetup = {
  /** In-game name: the account's nick or a guest name, already validated. */
  name: string;
  /** The resolution and edge smoothing the engine draws with; the screen's own when absent. */
  display?: Display;
  /** Console commands for the player's settings (lib/game/setup), run before connecting. */
  commands?: readonly string[];
  /** Files to put in the game folder before connecting, such as the player's spray. */
  files?: readonly { path: string; data: Uint8Array }[];
  /** Who the admin plugin knows us by, for a player profile: in place of the browser's secret. */
  admin?: JoinAdmin;
};

/** A player profile's secret for the admin plugin, and its password for a name and password admin (setup/profiles). */
export type JoinAdmin = { key?: string; password?: string };

/**
 * A map change's steps: `started` as the engine leaves the map it was on to reconnect, `connected` once it reaches
 * the server on the next map, `loaded` once it's in the match again.
 */
export type MapChangeStep = "started" | "connected" | "loaded";

/** What a map change that stops making progress (JoinWatch) ends the match with. */
export const CHANGE_STALLED = "The server stopped answering while changing map.";

/** The address the engine connects to; the transport carries every packet to the one real server behind it. */
const SERVER = { ip: [10, 0, 0, 1] as [number, number, number, number], port: 27015 };

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void; reject: (error: unknown) => void };

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  promise.catch(() => {});
  return { promise, resolve, reject };
}

/** Why a server turned the join down for now: it's full, or busy with joins from one address. Both pass. */
export type Refusal = Exclude<Rejection, "other">;

export type KeepTrying = {
  /** Reads the server's player count now, where the page can (the play page's server.json). */
  look?: (signal: AbortSignal) => Promise<SlotCount | null>;
  /** Stop waiting: the wait rejects with the signal's reason, and the engine stays up for the next Keep trying. */
  signal: AbortSignal;
  onWait: (status: WaitStatus) => void;
  /** A try got in: the map loads from here, reported through the join's onStatus as in a first join. */
  onJoining: () => void;
};

/**
 * The server turned the join down for a reason that passes (Refusal). The engine stays up, not connected, so
 * `keepTrying` can wait for a slot and join in it without starting the engine again, which a page can do only once.
 * It resolves with the engine once in the match; any failure but Stop waiting stops the engine, as in a first join.
 */
export class ServerFull extends Error {
  override name = "ServerFull";
  readonly why: Refusal;
  readonly keepTrying: (opts: KeepTrying) => Promise<Engine>;

  constructor(why: Refusal, keepTrying: (opts: KeepTrying) => Promise<Engine>) {
    super(describeRejection(why, ""));
    this.why = why;
    this.keepTrying = keepTrying;
  }
}

/** One try at the server: its answer (in, or turned down for now), then the match. */
type Attempt = { connected: Deferred<void>; ingame: Deferred<void>; refused: Deferred<Refusal> };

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
  const manifestFor = async (map: string, abort: AbortSignal) => {
    const res = await (opts.transport.fetchContent ?? fetch)(`${base}manifest.json?map=${encodeURIComponent(map)}`, {
      signal: abort,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`The server's file list didn't load (HTTP ${res.status}).`);
    const data: unknown = await res.json();
    return opts.builds ? { ...GameManifest.parse(data), engine: opts.builds.engine } : ContentManifest.parse(data);
  };
  const manifest = await manifestFor(opts.map, signal);
  const store = await (opts.store ?? openStore)();
  if (!opts.store) void keepOnDevice();
  const plan = planJoin(manifest, await store.hashes(), opts.builds);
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
  // In the match: from the first time in, through map changes, until it ends. A failure from then on ends it.
  let playing = false;
  // A map change under way, and its check for a stall.
  let changing = false;
  // Only a scheduled rotation deliberately disconnects. Its preparation ends on Leave or a failed session.
  let preparing: AbortController | undefined;
  let changeWatch: ReturnType<typeof setInterval> | undefined;
  // A match ends once, for the first reason heard: a kick's line comes before the engine sends its disconnect.
  let ended = false;
  const end = (reason: string) => {
    if (ended || signal.aborted) return;
    ended = true;
    preparing?.abort();
    clearInterval(changeWatch);
    opts.onEnd(reason);
  };
  const fail = (message: string) => {
    if (fatal) return;
    fatal = message;
    failures.reject(new Error(message));
    if (playing) {
      stopEngine(running);
      end(message);
    }
  };
  // The engine leaving the match without a line that says why (engine/leaving).
  const leaving = new LeaveWatch(() => end("The connection to the server ended."));

  // A file the server precaches that the engine can neither find nor download sends its resource check into a
  // synchronous loop that leaks memory until it aborts. cl_allowdownload 1 (below) avoids it; this names the files.
  const resources = new ResourceCheck();
  let loopReason: string | undefined;
  // A join gives up after a while without progress (connected, map loading, a file arriving): see JoinWatch. Each
  // try at the server starts its own, and so does each map change.
  let join = new JoinWatch(Date.now());
  const progressed = (step: JoinStep, connect: number, detail?: string) => {
    join.progress(step, Date.now());
    status.progress.connect = Math.max(status.progress.connect, connect);
    if (detail) status.detail = detail;
    emit();
  };

  // A map change: the engine reconnects, and loads the next map as it joined the first, with the same lines.
  const startChange = (target?: string) => {
    if (!playing || changing || ended) return;
    changing = true;
    join = new JoinWatch(Date.now());
    status.progress.connect = 0;
    status.detail = "Changing map";
    emit();
    opts.onMapChange?.("started", target);
    changeWatch = setInterval(() => {
      if (join.stalled(Date.now())) end(CHANGE_STALLED);
    }, 1000);
  };
  const finishChange = () => {
    changing = false;
    clearInterval(changeWatch);
    status.progress.connect = 1;
    status.detail = "In game";
    emit();
    opts.onMapChange?.("loaded");
  };
  signal.addEventListener("abort", () => clearInterval(changeWatch), { once: true });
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

  // The try at the server under way; none between tries, while the engine waits for the player to keep trying.
  let attempt: Attempt | undefined;
  const onLine = (line: string) => {
    opts.onLine?.(line);
    const event = classify(line);
    if (!event) return;
    if (preparing && event.kind !== "error") return;
    if (event.kind === "error") fail(event.message);
    // The engine drops a refused connection without a word of its own. Xash3D FWGS sends the refusal twice: only the
    // try still waiting for its answer takes it. Full or busy passes, so the engine waits (ServerFull); else it ends.
    // A map change turned down ends the match: the player held a slot, and the engine has left the server.
    else if (event.kind === "rejected") {
      if (event.why === "other" || changing) fail(describeRejection(event.why, event.reason));
      else attempt?.refused.resolve(event.why);
    } else if (event.kind === "disconnected") {
      if (playing) end(event.reason);
      else if (attempt) fail(event.reason);
    } else if (event.kind === "reconnecting") {
      leaving.reconnect();
      startChange();
    } else if (event.kind === "connected") {
      progressed("connected", 0.35, "Connected, loading the map");
      if (changing) opts.onMapChange?.("connected");
      else attempt?.connected.resolve();
    } else if (event.kind === "loading") progressed("loading", 0.6);
    else if (event.kind === "ingame") {
      if (changing) finishChange();
      else attempt?.ingame.resolve();
    } else if (event.kind === "missing") resources.missingFile(event.name);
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
    sendto: ({ data }) => {
      const packet = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      opts.transport.send(packet);
      if (playing && !preparing) leaving.sent(packet);
    },
  });
  opts.transport.onDatagram((d) => net.deliver(d, SERVER));
  opts.transport.onClose((reason) => (playing ? end(reason) : fail(reason)));

  const modules: Partial<Record<EngineModuleName, Uint8Array>> = {};
  const fsReady = deferred<EngineFS>();
  let booting: Promise<Booted> | undefined;
  let chosen: JoinSetup | undefined;
  const boot = () => {
    booting = opts.setup.then((setup) => {
      chosen = setup;
      return bootEngine({
        canvas: opts.canvas,
        modules: modules as Record<EngineModuleName, Uint8Array>,
        net,
        onLine,
        onFatal: (message) => fail(loopReason ?? message),
        display: setup.display,
      });
    });
    booting.then(({ engine }) => {
      running = engine;
      status.progress.engine = 1;
      emit();
      fsReady.resolve(engine.em!.FS);
    }, fsReady.reject);
  };

  // Game files go into the engine's file system once it has started. Until then they wait in memory, and the downloads
  // carry on: a file waiting for the engine mustn't hold up the next. `written` keeps each path's SHA-256, for a map
  // change while waiting for a slot.
  const writes: Promise<void>[] = [];
  const written = new Map<string, string>();
  await Promise.race([
    download(plan.items, {
      base,
      fetchContent: opts.transport.fetchContent,
      store,
      signal,
      onBytes,
      onItem: (item, data) => {
        if (item.target.kind === "module") {
          modules[item.target.name] = data;
          if (engineModules.every((n) => modules[n])) boot();
          return;
        }
        const { path } = item.target;
        const write = fsReady.promise.then((fs) => {
          writeGameFile(fs, path, data);
          written.set(path, item.sha256);
        });
        // Awaited below, after the engine starts; if it never does, that failure is the one reported.
        write.catch(() => {});
        writes.push(write);
      },
    }),
    failures.promise,
  ]);
  for (const s of ["files", "map"] as const) status.progress[s] = 1;
  if (!booting) throw new Error("The engine modules didn't load.");
  if (!chosen) {
    status.detail = "Game files ready";
    emit();
  }
  const booted = await Promise.race([booting, failures.promise]);
  await Promise.race([Promise.all(writes), failures.promise]);
  const setup = chosen!;
  const { engine } = booted;
  signal.throwIfAborted();

  status.detail = "Connecting to the server";
  emit();
  await Promise.race([opts.transport.ready, failures.promise]);
  engine.em!.FS.chdir("/rodir");
  for (const file of setup.files ?? []) writeGameFile(engine.em!.FS, file.path, file.data);
  // What each map needs from the engine's settings (mapSettings.ts), as the engine loads it: the join sets them for the
  // map it expects, and this catches any other, as at a map change. The renderer takes them at its next frame. A map
  // opened in the match is only being listed (engine/mapLoads), so it's left alone; the lines that start and end a
  // load come through as they're printed, so `playing` and `changing` are up to date at each open.
  const stopWatchingMaps = watchMapLoads(engine.em!.FS, (map) => {
    if (playing && !changing) return;
    queueMicrotask(() => {
      for (const command of mapCommands(map)) engine.Cmd_ExecuteString(command);
    });
  });
  signal.addEventListener("abort", stopWatchingMaps, { once: true });
  const address = `${SERVER.ip.join(".")}:${SERVER.port}`;
  let loadedMap = opts.map;
  /** Puts the files of `map` the engine doesn't hold yet in place: trimmed WADs often share paths. */
  const loadMap = async (map: string, abort: AbortSignal) => {
    const manifest = await manifestFor(map, abort);
    if (manifest.map.toLowerCase() !== map.toLowerCase())
      throw new Error("The server returned another map's file list.");
    const next = planJoin(manifest, await store.hashes(), opts.builds);
    const fs = engine.em!.FS;
    await download(missingFiles(next.items, written), {
      base,
      fetchContent: opts.transport.fetchContent,
      store,
      signal: abort,
      onBytes: () => {
        if (preparing) join.progress("downloaded", Date.now());
      },
      onItem: (item, data) => {
        if (item.target.kind !== "file") return;
        abort.throwIfAborted();
        writeGameFile(fs, item.target.path, data);
        written.set(item.target.path, item.sha256);
      },
    });
    loadedMap = map;
  };

  // The server gives the disconnect a second to arrive before changelevel. Use the rest of the
  // pause for the new manifest and verified files, without overwriting the running map's textures.
  const rotate = (map: string) => {
    if (!playing || changing || ended || signal.aborted) return;
    preparing = new AbortController();
    const abort = AbortSignal.any([signal, preparing.signal]);
    startChange(map);
    const reconnect = async () => {
      engine.Cmd_ExecuteString("disconnect");
      status.detail = `Preparing ${map}`;
      emit();
      await waitForRotation(map, loadMap(map, abort), opts.look, abort);
      preparing = undefined;
      progressed("connect", 0.1, "Reconnecting to the server");
      for (const command of mapCommands(map)) engine.Cmd_ExecuteString(command);
      engine.Cmd_ExecuteString(`connect ${address}`);
    };
    void reconnect().catch((error: unknown) => {
      if (!abort.aborted) fail(describe(error));
    });
  };

  engine.main();
  try {
    opts.onStarted?.(booted, rotate);
  } catch (error) {
    // The in-game screens are extras: without them the engine's own HUD still works.
    console.warn("[game] in-game screens are off:", error);
  }
  const pixelRatio = setup.display?.pixelRatio ?? (() => window.devicePixelRatio);
  // The HUD's size for the game picture, as the in-game screens work theirs out (components/game/overlay/useHudSize).
  const size = () => hudSize({ width: opts.canvas.clientWidth, height: opts.canvas.clientHeight });
  keepHudScale(engine, () => hudScale(pixelRatio(), size()), signal);

  /** `step`, unless the engine fails, the join stalls (JoinWatch) or `abort` fires first. */
  const watched = async <T>(step: Promise<T>, abort?: AbortSignal): Promise<T> => {
    let timer: ReturnType<typeof setInterval> | undefined;
    let stop: (() => void) | undefined;
    const stopped = new Promise<never>((_, reject) => {
      timer = setInterval(() => {
        if (join.stalled(Date.now())) reject(new Error("The server stopped answering while we were joining."));
      }, 1000);
      if (!abort) return;
      stop = () => reject(abort.reason);
      if (abort.aborted) stop();
      else abort.addEventListener("abort", stop, { once: true });
    });
    try {
      return await Promise.race([step, failures.promise, stopped]);
    } finally {
      clearInterval(timer);
      if (stop) abort?.removeEventListener("abort", stop);
    }
  };

  /**
   * One try at the server: runs `commands`, the last of which connects, and settles once the server lets us in (the
   * try, to follow into the match) or turns us down for now. Stopped through `abort`, it drops the connection.
   */
  const knock = async (commands: readonly string[], abort?: AbortSignal): Promise<Attempt | Refusal> => {
    const current: Attempt = { connected: deferred(), ingame: deferred(), refused: deferred() };
    attempt = current;
    join = new JoinWatch(Date.now());
    status.progress.connect = 0;
    status.detail = "Connecting to the server";
    for (const command of commands) engine.Cmd_ExecuteString(command);
    progressed("connect", 0.1);
    try {
      const answer = await watched(
        Promise.race([current.connected.promise.then(() => current), current.refused.promise]),
        abort,
      );
      if (typeof answer === "string") attempt = undefined;
      return answer;
    } catch (error) {
      attempt = undefined;
      if (abort?.aborted) engine.Cmd_ExecuteString("disconnect");
      throw error;
    }
  };

  /** Follows a try the server let in to the match. */
  const inGame = async (current: Attempt): Promise<Engine> => {
    try {
      await watched(current.ingame.promise);
    } catch (error) {
      stopEngine(engine);
      throw error;
    }
    status.progress.connect = 1;
    status.detail = "In game";
    emit();
    playing = true;
    return engine;
  };

  let first: Attempt | Refusal;
  try {
    first = await knock(
      joinCommands({
        name: setup.name,
        address,
        pixelRatio: pixelRatio(),
        hudSize: size(),
        adminKey: setup.admin?.key ?? opts.adminKey,
        adminPassword: setup.admin?.password,
        hasGameConfig: written.has("cstrike/config.cfg"),
        // The map's needs win over the player's settings, and are set before the map loads, so it loads as it needs.
        settings: [...(setup.commands ?? []), ...mapCommands(opts.map)],
      }),
    );
  } catch (error) {
    stopEngine(engine);
    throw error;
  }
  if (typeof first !== "string") return inGame(first);

  // Turned down for now. The engine stays up, not connected, until the player keeps trying.
  let tries = 1;
  throw new ServerFull(first, async ({ look, signal: stop, onWait, onJoining }) => {
    // Ends the wait on Stop waiting, and on any failure, so no try follows it.
    const quit = new AbortController();
    const onStop = () => quit.abort(stop.reason);
    if (stop.aborted) onStop();
    else stop.addEventListener("abort", onStop, { once: true });
    const got: { attempt?: Attempt } = {};
    try {
      await Promise.race([
        waitForSlot({
          look,
          tried: tries,
          signal: quit.signal,
          onStatus: onWait,
          tryJoin: async (abort, count) => {
            if (count?.map && count.map !== loadedMap) await loadMap(count.map, abort);
            tries++;
            const answer = await knock([`connect ${address}`], abort);
            if (typeof answer === "string") return "refused";
            got.attempt = answer;
            return "joined";
          },
        }),
        failures.promise,
      ]);
    } catch (error) {
      quit.abort(error);
      // Stop waiting leaves the engine up for the next Keep trying; anything else ends the join.
      if (!stop.aborted) stopEngine(engine);
      throw error;
    } finally {
      stop.removeEventListener("abort", onStop);
    }
    onJoining();
    return inGame(got.attempt!);
  });
}

/**
 * Keeps the game's HUD the size of ours when the window changes size (going full screen, say). That changes the HUD's
 * size for the game picture, which fills the window (lib/game/hudSize), and the pixel ratio the engine draws at when a
 * resolution was chosen (engine/display).
 */
function keepHudScale(engine: Engine, hudScaleNow: () => number, signal: AbortSignal): void {
  let scale = hudScaleNow();
  window.addEventListener(
    "resize",
    () => {
      const next = hudScaleNow();
      if (next === scale) return;
      scale = next;
      engine.Cmd_ExecuteString(`hud_scale ${scale}`);
    },
    { signal },
  );
}

const pending = new WeakMap<Engine, Pick<Picture, "brightness" | "gamma">>();

/**
 * Changes brightness and gamma in the running game, for the Picture panel (design/in-game-picture.html, B). A slider
 * can move many times a frame, so the commands go out once per frame, with the latest values.
 */
export function setPicture(
  engine: Engine,
  picture: Pick<Picture, "brightness" | "gamma">,
  frame: (run: () => void) => void = (run) => void requestAnimationFrame(run),
): void {
  const waiting = pending.has(engine);
  pending.set(engine, picture);
  if (waiting) return;
  frame(() => {
    const latest = pending.get(engine);
    pending.delete(engine);
    if (latest) for (const command of liveCommands(latest)) engine.Cmd_ExecuteString(command);
  });
}

export { describe };
