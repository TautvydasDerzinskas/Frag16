// Starts the WebAssembly engine from module bytes we already hold (cached or just downloaded), so the
// engine never fetches anything itself.
import type { EngineModuleName } from "@frag16/protocol";
import type { Net, Xash3D } from "xash3d-fwgs";
import { disableMicrophone } from "./audio";
import { backgroundLoop } from "./background";
import { type Display, forceContext, overridePixelRatio, renewTemporaryIndexStorage, watchDraws } from "./display";
import { captureRuntime, type EngineRuntime } from "./runtime";
import { catchPointerLockRefusals } from "./pointerLock";
import { frameCounter, type FrameCounter } from "./frames";
import { keepGlState } from "./glState";
import { loopPace, messagePoster, unclampLoop } from "./loop";

export type Engine = Xash3D;
export type EngineFS = NonNullable<Xash3D["em"]>["FS"];

export type BootOptions = {
  canvas: HTMLCanvasElement;
  modules: Record<EngineModuleName, Uint8Array>;
  /** The engine's network layer; without one it can't reach any server. */
  net: Net;
  /** Every line the engine prints. */
  onLine: (line: string) => void;
  /** The engine aborted or exited. */
  onFatal: (message: string) => void;
  /** The resolution and edge smoothing to draw with (engine/display); the screen's own when absent. */
  display?: Display;
};

/** Emscripten throws plain objects (ExitStatus has name, message and status), so String() alone says "[object Object]". */
export function describe(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (e && typeof e === "object") {
    const o = e as { message?: unknown; status?: unknown };
    if (typeof o.message === "string" && o.message) return o.message;
    if (o.status !== undefined) return `exit status ${String(o.status)}`;
    return JSON.stringify(e);
  }
  return String(e);
}

export type Booted = {
  engine: Engine;
  /** The engine's memory and symbols, for the in-game screens. Missing if the engine started some other way. */
  runtime: EngineRuntime | undefined;
  /** The engine's frames as they end, for the HUD's FPS counter. */
  frames: FrameCounter;
};

/**
 * Follows Emscripten's run dependencies: the engine's libraries loading, which carries on after init() resolves.
 * main() must wait for none to be left: started sooner, the engine sets itself up before its libraries are in and
 * corrupts its memory ("memory access out of bounds", then "table index is out of bounds").
 */
export function runDependencies(): { monitor: (left: number) => void; settled: () => Promise<void> } {
  let left = 0;
  let waiting: (() => void)[] = [];
  return {
    monitor: (count) => {
      left = count;
      if (left > 0) return;
      for (const wake of waiting) wake();
      waiting = [];
    },
    settled: () => (left === 0 ? Promise.resolve() : new Promise((wake) => waiting.push(wake))),
  };
}

export async function bootEngine({ canvas, modules, net, onLine, onFatal, display }: BootOptions): Promise<Booted> {
  const { Xash3D } = await import("xash3d-fwgs");
  const urls = Object.fromEntries(
    Object.entries(modules).map(([name, bytes]) => [
      name,
      URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/wasm" })),
    ]),
  ) as Record<EngineModuleName, string>;
  let runtime: EngineRuntime | undefined;
  let stopWatching: (() => void) | undefined;
  const fatal = (message: string) => {
    stopWatching?.();
    onFatal(message);
  };
  const loading = runDependencies();
  const frames = frameCounter();
  let post: ReturnType<typeof messagePoster> | undefined;
  const pace = loopPace(
    (task) => (post ??= messagePoster())(task),
    (task, ms) => window.setTimeout(task, ms),
  );
  catchPointerLockRefusals(canvas);
  forceContext(canvas, display?.antialias);
  keepGlState(canvas);
  renewTemporaryIndexStorage(canvas);
  watchDraws(canvas, () => {
    frames.drew();
    pace.drew();
  });
  const engine = new Xash3D({
    canvas,
    arguments: ["-windowed", "-game", "cstrike", "-dev", "1"],
    libraries: {
      xash: urls.xash,
      filesystem: urls.filesystem,
      menu: urls.menu,
      client: urls.client,
      // The wrapper always preloads this slot as dlls/hl_emscripten_wasm32.wasm; CS is preloaded below under
      // the name the engine opens, so this slot gets the small filesystem module instead of a second CS copy.
      server: urls.filesystem,
      render: { gl4es: urls.render },
    },
    // liblist.gam's `gamedll_linux "dlls/cs.so"` becomes dlls/cs_emscripten_wasm32.so, which the engine dlopens
    // inside main(), where it can't fetch: it has to be preloaded.
    dynamicLibraries: ["dlls/cs_emscripten_wasm32.so", "/rwdir/filesystem_stdio.wasm"],
    filesMap: {
      "dlls/cs_emscripten_wasm32.so": urls.server,
      "dlls/hl_emscripten_wasm32.so": urls.server,
      "/rwdir/filesystem_stdio.wasm": urls.filesystem,
    },
    module: {
      print: onLine,
      printErr: onLine,
      onAbort: (what: unknown) => fatal(`The game engine stopped: ${describe(what)}`),
      onExit: (code: number) => fatal(`The game engine exited (code ${code}).`),
      monitorRunDependencies: loading.monitor,
      // Called after each tick of the engine's main loop; the FPS counter counts the ticks it drew in.
      postMainLoop: () => {
        frames.tick(performance.now());
        pace.ticked();
      },
      // Emscripten lets the page instantiate the engine itself. We do, from the bytes we hold, to keep its memory,
      // function table and exports for the in-game screens.
      instantiateWasm: (
        imports: WebAssembly.Imports,
        done: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void,
      ) => {
        disableMicrophone(imports);
        // Wrap the foreground timing first so restoring the tab also restores Unlimited's scheduler.
        unclampLoop(imports, pace.schedule);
        let sdl: WebAssembly.Exports | undefined;
        stopWatching = backgroundLoop(imports, canvas.ownerDocument, () => sdl);
        if (display?.pixelRatio && !overridePixelRatio(imports, display.pixelRatio))
          console.warn("[game] The engine draws at the screen's resolution: its pixel ratio import wasn't found.");
        WebAssembly.instantiate(modules.xash as Uint8Array<ArrayBuffer>, imports).then(
          ({ instance, module }) => {
            sdl = instance.exports;
            try {
              runtime = captureRuntime(instance, imports);
            } catch (error) {
              console.warn("[game] in-game screens are off:", error);
            }
            done(instance, module);
          },
          (error: unknown) => onFatal(`The game engine didn't start: ${describe(error)}`),
        );
        return {};
      },
    },
  });
  // The wrapper hands `net` to the engine only while it starts, so it must be set before init().
  engine.net = net;
  // The module URLs are never revoked: the engine keeps loading libraries after init() resolves (revoking them
  // then failed with "table index is out of bounds"), and it can start only once per page, so they last as long
  // as the page (about 7 MB).
  await engine.init();
  await loading.settled();
  return { engine, runtime, frames };
}

/**
 * Shuts the engine down. Emscripten ends its main loop by throwing (a bare `Infinity` here), which would otherwise
 * replace the reason the game is stopping.
 */
export function stopEngine(engine: Pick<Engine, "quit"> | undefined): void {
  try {
    engine?.quit();
  } catch {
    // The engine unwinding its main loop, not an error.
  }
}

/** Writes a game file into the engine's read-only root. */
export function writeGameFile(fs: EngineFS, path: string, data: Uint8Array): void {
  const full = `/rodir/${path}`;
  fs.mkdirTree(full.slice(0, full.lastIndexOf("/")));
  fs.writeFile(full, data);
}
