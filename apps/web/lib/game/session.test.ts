import { ContentManifest, engineModules } from "@frag16/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BootOptions } from "./engine/boot";
import { STALL_MS } from "./engine/joinWatch";
import {
  CHANGE_STALLED,
  joinServer,
  type JoinOptions,
  type JoinSetup,
  type JoinStatus,
  type MapChangeStep,
  ServerFull,
} from "./session";
import type { SlotCount } from "./slotWait";

// A join against a stand-in engine and server: the engine runs whatever it's told, and the server answers each
// connect from a script, with the lines the real engine logs.
const fake = vi.hoisted(() => ({
  boots: 0,
  onLine: (_line: string) => {},
  /** What the server answers the nth connect with (n from 1). */
  answers: (_n: number): string[] => [],
  connects: 0,
  commands: [] as string[],
  files: new Map<string, number>(),
  downloaded: [] as string[],
  quit: 0,
  /** Sends a packet from the engine, as its network layer does. */
  sendto: (_packet: { data: Int8Array }) => {},
}));

const engine = {
  em: {
    FS: {
      chdir: () => {},
      mkdirTree: () => {},
      writeFile: (path: string, data: Uint8Array) => fake.files.set(path, data.length),
      open: (_path: string, _flags: unknown, _mode?: number): unknown => ({}),
    },
  },
  main: () => {},
  quit: () => fake.quit++,
  Cmd_ExecuteString: (command: string) => {
    fake.commands.push(command);
    if (!command.startsWith("connect ")) return;
    const lines = fake.answers(++fake.connects);
    // The server's answer comes back over the network, after the command.
    queueMicrotask(() => lines.forEach((line) => fake.onLine(line)));
  },
};

/** The file system's own open(): a join watches it for the maps the engine opens (engine/mapLoads), until it stops. */
const fsOpen = engine.em.FS.open;

vi.mock("./engine/boot", async (original) => ({
  ...(await original<typeof import("./engine/boot")>()),
  bootEngine: async (opts: BootOptions) => {
    fake.boots++;
    fake.onLine = opts.onLine;
    return { engine, runtime: undefined, frames: {} };
  },
}));
// The network layer only carries packets: the engine's go out through the join's sender.
vi.mock("./engine/net", () => ({
  GameNet: function GameNet(sender: { sendto: (packet: { data: Int8Array }) => void }) {
    fake.sendto = sender.sendto;
  },
}));
vi.mock("./content/store", () => ({
  openStore: vi.fn(async () => ({ hashes: async () => new Set(), get: async () => undefined, put: async () => {} })),
  keepOnDevice: vi.fn(async () => true),
}));
vi.mock("./content/download", () => ({
  download: async (items: { target: { kind: string; path?: string } }[], opts: { onItem: Function }) => {
    for (const item of items) {
      if (item.target.path) fake.downloaded.push(item.target.path);
      await opts.onItem(item, new Uint8Array(4));
    }
  },
}));

const hash = (c: string) => c.repeat(64);
/** The server's file list for a map: the same shared files, and the map's own. */
const manifest = (map: string) => ({
  version: 1,
  map,
  engine: Object.fromEntries(engineModules.map((name, i) => [name, { size: 4, sha256: hash(String(i)) }])),
  files: [
    { path: "cstrike/models/v_ak47.mdl", size: 4, sha256: hash("a") },
    { path: `cstrike/maps/${map}.bsp`, size: 4, sha256: hash(map === "de_dust2" ? "b" : "c") },
  ],
  custom: [],
});

const REFUSED = "^1Server was reject the connection:^7 server is full";
const IN = ["BUILD 4271 SERVER (0 CRC)", "Setting up renderer...", "client connected at 1.20 sec"];

function options(setup: JoinSetup = { name: "Viper" }): JoinOptions {
  return {
    canvas: {} as HTMLCanvasElement,
    contentBase: "content/",
    map: "de_dust2",
    transport: { ready: Promise.resolve(), send: () => {}, onDatagram: () => {}, onClose: () => {}, close: () => {} },
    setup: Promise.resolve(setup),
    signal: new AbortController().signal,
    onStatus: () => {},
    onEnd: () => {},
  };
}

/** Joins until the server turns the join down, as a full server does. */
async function refused(setup?: JoinSetup): Promise<ServerFull> {
  const error = await joinServer(options(setup)).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ServerFull);
  return error as ServerFull;
}

const count = (players: number, map = "de_dust2"): SlotCount => ({ players, slots: 22, map });
const connects = () => fake.commands.filter((c) => c.startsWith("connect "));

beforeEach(() => {
  Object.assign(fake, { boots: 0, connects: 0, commands: [], files: new Map(), downloaded: [], quit: 0 });
  // The tests' joins don't stop, so each would go on watching the engine's file opens.
  engine.em.FS.open = fsOpen;
  vi.stubGlobal("window", { alert: () => {}, devicePixelRatio: 1, addEventListener: () => {} });
  // The page's frames, each long enough for the engine's grace after it leaves (engine/leaving).
  vi.stubGlobal("requestAnimationFrame", (callback: (now: number) => void) =>
    setTimeout(() => callback(performance.now() + 1000), 0),
  );
  vi.stubGlobal("fetch", async (url: string) => {
    const map = new URL(url, "http://play/").searchParams.get("map") ?? "";
    return new Response(JSON.stringify(manifest(map)));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("keyboard defaults at join", () => {
  it("binds the game controls on public web play before applying the player's settings", async () => {
    fake.answers = () => IN;
    const opts = options({ name: "Viper", commands: ["bind w +back"] });
    const { engine, ...game } = ContentManifest.parse(manifest(opts.map));
    opts.builds = { base: "https://frag16.com/play/build/", engine, files: [] };
    opts.transport.fetchContent = async () => Response.json(game);
    await joinServer(opts);
    expect(fake.downloaded).not.toContain("cstrike/config.cfg");
    const override = fake.commands.indexOf("bind w +back");
    expect(override).toBeGreaterThan(0);
    const before = fake.commands.slice(0, override);
    expect(before).toEqual(
      expect.arrayContaining([
        "bind w +forward",
        "bind a +moveleft",
        "bind s +back",
        "bind d +moveright",
        "bind r +reload",
        "bind e +use",
        "bind q lastinv",
        "bind 1 slot1",
        "bind 0 slot10",
        "bind MWHEELUP invprev",
        "bind MWHEELDOWN invnext",
        "bind CTRL +duck",
        "bind z radio1",
        "bind x radio2",
        "bind c +duck",
        "bind v radio3",
      ]),
    );
    expect(override).toBeLessThan(fake.commands.indexOf(connects()[0]!));
  });

  it("keeps local bindings when the game already has a config", async () => {
    fake.answers = () => IN;
    const opts = options();
    const local = manifest(opts.map);
    local.files.push({ path: "cstrike/config.cfg", size: 4, sha256: hash("d") });
    vi.stubGlobal("fetch", async () => Response.json(local));
    await joinServer(opts);
    expect(fake.downloaded).toContain("cstrike/config.cfg");
    expect(fake.commands).not.toContain("bind w +forward");
    expect(fake.commands).toContain("bind c +duck");
  });
});

describe("joining a full server", () => {
  it("leaves the engine up, and Keep trying joins in it once a slot frees", async () => {
    fake.answers = (n) => (n === 1 ? [REFUSED, REFUSED] : IN);
    const full = await refused();
    expect(full.why).toBe("full");
    expect(full.message).toBe("The server is full.");
    expect(fake.quit).toBe(0);

    const onJoining = vi.fn();
    const tries: number[] = [];
    const joined = await full.keepTrying({
      look: async () => count(21),
      signal: new AbortController().signal,
      onWait: (status) => tries.push(status.attempts),
      onJoining,
    });
    expect(joined).toBe(engine);
    expect(fake.boots).toBe(1);
    expect(connects()).toEqual(["connect 10.0.0.1:27015", "connect 10.0.0.1:27015"]);
    expect(tries.at(-1)).toBe(2);
    expect(onJoining).toHaveBeenCalledOnce();
    expect(fake.quit).toBe(0);
  });

  it("joins as the player profile's admin, and Keep trying keeps it", async () => {
    fake.answers = (n) => (n === 1 ? [REFUSED] : IN);
    const full = await refused({ name: "Viper", admin: { key: "k3y-of-viper", password: "hunter22" } });
    const first = fake.commands.indexOf("connect 10.0.0.1:27015");
    expect(fake.commands.slice(0, first)).toEqual(
      expect.arrayContaining(['setinfo _oa "k3y-of-viper"', 'setinfo _pw "hunter22"']),
    );

    await full.keepTrying({
      look: async () => count(21),
      signal: new AbortController().signal,
      onWait: () => {},
      onJoining: () => {},
    });
    // The engine keeps its userinfo between connects: the try only connects again, so nothing resets the secrets.
    expect(fake.commands.slice(first + 1)).toEqual(["connect 10.0.0.1:27015"]);
  });

  it("waits out a server busy with joins from one address too", async () => {
    fake.answers = (n) => (n === 1 ? ["Server was reject the connection: too many connections from your address"] : IN);
    const busy = await refused();
    expect(busy.why).toBe("busy");
    await busy.keepTrying({ signal: new AbortController().signal, onWait: () => {}, onJoining: () => {} });
    expect(connects()).toHaveLength(2);
  });

  it("keeps the engine up on Stop waiting, for the next Keep trying", async () => {
    fake.answers = (n) => (n === 1 ? [REFUSED] : IN);
    const full = await refused();
    const stop = new AbortController();
    await expect(
      full.keepTrying({
        look: async () => count(22),
        signal: stop.signal,
        onWait: () => stop.abort(new Error("Stopped waiting")),
        onJoining: () => {},
      }),
    ).rejects.toThrow("Stopped waiting");
    expect(fake.quit).toBe(0);
    expect(connects()).toHaveLength(1);

    await full.keepTrying({
      look: async () => count(21),
      signal: new AbortController().signal,
      onWait: () => {},
      onJoining: () => {},
    });
    expect(connects()).toHaveLength(2);
    expect(fake.boots).toBe(1);
  });

  it("gets the new map's files before a try, when the server changed map during the wait", async () => {
    fake.answers = (n) => (n === 1 ? [REFUSED] : IN);
    const full = await refused();
    fake.downloaded = [];
    await full.keepTrying({
      look: async () => count(10, "de_inferno"),
      signal: new AbortController().signal,
      onWait: () => {},
      onJoining: () => {},
    });
    // Only the map's own file: the shared ones are in the engine already.
    expect(fake.downloaded).toEqual(["cstrike/maps/de_inferno.bsp"]);
    expect(fake.files.has("/rodir/cstrike/maps/de_inferno.bsp")).toBe(true);
  });

  it("ends the join on any other refusal, in the server's words, and stops the engine", async () => {
    fake.answers = () => ["^1Server was reject the connection:^7 invalid password"];
    await expect(joinServer(options())).rejects.toThrow("The server turned the join down: invalid password.");
    expect(fake.quit).toBe(1);
  });

  it("stops the engine when a try after the wait fails", async () => {
    fake.answers = (n) => (n === 1 ? [REFUSED] : ["Server was reject the connection: You are banned"]);
    const full = await refused();
    await expect(
      full.keepTrying({
        look: async () => count(21),
        signal: new AbortController().signal,
        onWait: () => {},
        onJoining: () => {},
      }),
    ).rejects.toThrow("The server turned the join down: You are banned.");
    expect(fake.quit).toBe(1);
  });
});

describe("game files kept elsewhere", () => {
  it("come from the store the page gives, and the browser's own cache is left alone", async () => {
    fake.answers = () => IN;
    const held = new Set([...engineModules.map((_, i) => hash(String(i))), hash("a"), hash("b")]);
    const store = vi.fn(async () => ({
      hashes: async () => held,
      get: async () => new Uint8Array(4),
      put: async () => {},
    }));
    const statuses: JoinStatus[] = [];
    await joinServer({ ...options(), store, onStatus: (s) => statuses.push(structuredClone(s)) });
    expect(store).toHaveBeenCalledOnce();
    const { openStore, keepOnDevice } = await import("./content/store");
    expect(openStore).not.toHaveBeenCalled();
    expect(keepOnDevice).not.toHaveBeenCalled();
    // Everything was on the device: nothing to download.
    expect(statuses.find((s) => s.detail === "Loading game files from this device")?.toDownload).toBe(0);
  });
});

describe("the game's own HUD", () => {
  it("joins at the size of ours for the game picture, and keeps it so when the window changes size", async () => {
    fake.answers = () => IN;
    let resize = () => {};
    vi.stubGlobal("window", {
      alert: () => {},
      devicePixelRatio: 2,
      addEventListener: (type: string, listener: () => void) => {
        if (type === "resize") resize = listener;
      },
    });
    const canvas = { clientWidth: 1920, clientHeight: 1080 };
    await joinServer({ ...options(), canvas: canvas as HTMLCanvasElement });
    // A Retina laptop's 1920 × 1080 window: ours draws 1.5 times its designed size, the game's 2 × 1.5.
    const first = fake.commands.indexOf("connect 10.0.0.1:27015");
    expect(fake.commands.slice(0, first)).toContain("hud_scale 3");
    // Out of full screen, down to 720p: both back to their designed size.
    Object.assign(canvas, { clientWidth: 1280, clientHeight: 720 });
    resize();
    expect(fake.commands.at(-1)).toBe("hud_scale 2");
  });
});

describe("what each map needs from the engine's settings", () => {
  /** The engine opening a map's BSP to read it, as it does to load the map, and to list the maps it holds. */
  const opens = (map: string) => engine.em.FS.open(`/rodir/cstrike/maps/${map}.bsp`, 0);
  const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  const connect = () => fake.commands.indexOf("connect 10.0.0.1:27015");

  it("sets them before connecting, for the map the join expects, after the player's own", async () => {
    fake.answers = () => IN;
    await joinServer({ ...options({ name: "Viper", commands: ["gl_vbo 0"] }), map: "de_dust2_extra" });
    const before = fake.commands.slice(0, connect());
    expect(before.lastIndexOf("gl_vbo 1")).toBeGreaterThan(before.indexOf("gl_vbo 0"));
  });

  it("sets them back for a map with no needs of its own", async () => {
    fake.answers = () => IN;
    await joinServer(options());
    expect(fake.commands.slice(0, connect())).toContain("gl_vbo 0");
  });

  it("sets them for the map the engine loads, if the server changed map before the join got there", async () => {
    fake.answers = () => {
      opens("de_dust2_extra");
      return IN;
    };
    await joinServer(options());
    await settled();
    expect(fake.commands.slice(connect())).toContain("gl_vbo 1");
  });

  it("sets them for each map the engine loads at a map change, once the engine's call is over", async () => {
    fake.answers = () => IN;
    await joinServer(options());
    fake.commands.length = 0;
    fake.onLine("reconnecting...");
    opens("de_dust2_extra");
    expect(fake.commands).toEqual([]);
    IN.forEach((line) => fake.onLine(line));
    await settled();
    expect(fake.commands).toEqual(["gl_vbo 1"]);
    fake.onLine("reconnecting...");
    opens("de_dust2");
    IN.forEach((line) => fake.onLine(line));
    await settled();
    expect(fake.commands).toEqual(["gl_vbo 1", "gl_vbo 0"]);
  });

  it("leaves them be when the engine reads the maps it holds to list them, in the match", async () => {
    fake.answers = () => IN;
    await joinServer(options());
    fake.commands.length = 0;
    opens("de_dust2_extra");
    await settled();
    expect(fake.commands).toEqual([]);
  });

  it("stops watching once the page stops the join", async () => {
    fake.answers = () => IN;
    const stop = new AbortController();
    await joinServer({ ...options(), signal: stop.signal });
    expect(engine.em.FS.open).not.toBe(fsOpen);
    stop.abort();
    expect(engine.em.FS.open).toBe(fsOpen);
  });
});

describe("a match ending", () => {
  /** A netchan packet's header, then the engine's disconnect (engine/leaving), as it sends it when it leaves. */
  const disconnect = {
    data: Int8Array.from([1, 0, 0, 0, 1, 0, 0, 0, 125, 105, 3, ...new TextEncoder().encode("disconnect"), 0]),
  };
  const leave = () => [1, 2, 3].forEach(() => fake.sendto(disconnect));
  const frameEnds = () => new Promise<void>((resolve) => setTimeout(resolve, 5));

  async function playing(signal = new AbortController().signal) {
    fake.answers = () => IN;
    const onEnd = vi.fn();
    await joinServer({ ...options(), signal, onEnd });
    return onEnd;
  }

  it("ends once, for the kick's reason, though the engine then sends its disconnect", async () => {
    const onEnd = await playing();
    fake.onLine('You were kicked from the game with message: "Player idle"');
    leave();
    await frameEnds();
    expect(onEnd.mock.calls).toEqual([["The server kicked you for being idle."]]);
  });

  it("ends when the engine leaves without a line that says why", async () => {
    const onEnd = await playing();
    leave();
    expect(onEnd).not.toHaveBeenCalled();
    await frameEnds();
    expect(onEnd.mock.calls).toEqual([["The connection to the server ended."]]);
  });

  it("carries on through a map change, where the engine says it is reconnecting", async () => {
    const onEnd = await playing();
    leave();
    fake.onLine("reconnecting...");
    await frameEnds();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it("says nothing once the page has stopped the join, as on Leave server", async () => {
    const stop = new AbortController();
    const onEnd = await playing(stop.signal);
    leave();
    stop.abort();
    await frameEnds();
    expect(onEnd).not.toHaveBeenCalled();
  });

  describe("a scheduled rotation", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      fake.answers = () => IN;
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    async function rotating(overrides: Partial<JoinOptions> = {}) {
      const onEnd = vi.fn();
      const onMapChange = vi.fn();
      let rotate!: (map: string) => void;
      await joinServer({
        ...options(),
        onStarted: (_, change) => {
          rotate = change;
        },
        onMapChange,
        onEnd,
        ...overrides,
      });
      fake.downloaded.length = 0;
      rotate("de_nuke");
      return { rotate, onEnd, onMapChange };
    }

    it("disconnects once, waits seven seconds and waits out stale server replies", async () => {
      const look = vi
        .fn()
        .mockResolvedValueOnce(count(2))
        .mockResolvedValueOnce(null)
        .mockResolvedValue(count(1, "de_nuke"));
      const { rotate, onEnd, onMapChange } = await rotating({ look });
      rotate("de_nuke");
      expect(fake.commands.at(-1)).toBe("disconnect");
      leave();
      fake.onLine("Disconnected");
      await vi.advanceTimersByTimeAsync(6999);
      expect(look).not.toHaveBeenCalled();
      expect(fake.downloaded).toEqual(["cstrike/maps/de_nuke.bsp"]);
      await vi.advanceTimersByTimeAsync(2000);
      expect(connects()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(connects()).toEqual(["connect 10.0.0.1:27015", "connect 10.0.0.1:27015"]);
      expect(fake.commands.filter((cmd) => cmd === "disconnect")).toHaveLength(1);
      expect(onMapChange.mock.calls).toEqual([["started", "de_nuke"], ["connected"], ["loaded"]]);
      expect(onEnd).not.toHaveBeenCalled();
      leave();
      await vi.advanceTimersByTimeAsync(100);
      expect(onEnd).toHaveBeenCalledOnce();
    });

    it("waits for the host's files and replaces a shared texture archive on every visit", async () => {
      const opts = options();
      let ready!: () => void;
      const slow = new Promise<void>((resolve) => {
        ready = resolve;
      });
      const wad = "valve/halflife.wad";
      opts.transport.fetchContent = async (url) => {
        const name = new URL(url, "http://play/").searchParams.get("map")!;
        if (name === "de_nuke") await slow;
        const data = manifest(name);
        data.files.push({ path: wad, size: 4, sha256: hash(name === "de_nuke" ? "f" : "d") });
        return Response.json(data);
      };
      const { rotate, onEnd } = await rotating({ transport: opts.transport });
      await vi.advanceTimersByTimeAsync(9000);
      expect(connects()).toHaveLength(1);
      ready();
      await vi.advanceTimersByTimeAsync(1);
      expect(connects()).toHaveLength(2);
      expect(fake.downloaded).toContain(wad);
      fake.downloaded.length = 0;
      rotate("de_dust2");
      await vi.advanceTimersByTimeAsync(7000);
      expect(fake.downloaded).toEqual([wad]);
      expect(connects()).toHaveLength(3);
      expect(onEnd).not.toHaveBeenCalled();
    });

    it("stops polling when the server never switches", async () => {
      const look = vi.fn(async () => count(1));
      const { onEnd } = await rotating({ look });
      await vi.advanceTimersByTimeAsync(100_000);
      expect(onEnd.mock.calls).toEqual([[CHANGE_STALLED]]);
      const calls = look.mock.calls.length;
      await vi.advanceTimersByTimeAsync(5000);
      expect(look).toHaveBeenCalledTimes(calls);
      expect(connects()).toHaveLength(1);
    });

    it("cancels the delayed reconnect on Leave", async () => {
      const stop = new AbortController();
      const { onEnd } = await rotating({ signal: stop.signal });
      stop.abort();
      await vi.advanceTimersByTimeAsync(10000);
      expect(connects()).toHaveLength(1);
      expect(onEnd).not.toHaveBeenCalled();
    });

    it("does not reconnect with the wrong map's textures", async () => {
      const opts = options();
      opts.transport.fetchContent = async () => Response.json(manifest(opts.map));
      const { onEnd } = await rotating({ transport: opts.transport });
      await vi.advanceTimersByTimeAsync(10000);
      expect(onEnd).toHaveBeenCalledWith(expect.stringContaining("file list"));
      expect(connects()).toHaveLength(1);
    });
  });

  describe("a map change", () => {
    /** In the match, then the map changes. `first` runs just before, as the clocks a test fakes must. */
    async function changing(first = () => {}) {
      fake.answers = () => IN;
      const onEnd = vi.fn();
      const steps: MapChangeStep[] = [];
      const statuses: JoinStatus[] = [];
      await joinServer({
        ...options(),
        onEnd,
        onMapChange: (step) => steps.push(step),
        onStatus: (status) => statuses.push(status),
      });
      statuses.length = 0;
      first();
      // The server says reconnect: the engine sends its disconnect and says so in the same frame.
      leave();
      fake.onLine("reconnecting...");
      return { onEnd, steps, statuses };
    }

    it("reports its steps and the next map's load as a join's, and the match carries on", async () => {
      const { onEnd, steps, statuses } = await changing();
      expect(steps).toEqual(["started"]);
      expect(statuses.at(-1)).toMatchObject({ stage: "connect", detail: "Changing map" });
      IN.forEach((line) => fake.onLine(line));
      await frameEnds();
      expect(steps).toEqual(["started", "connected", "loaded"]);
      expect(statuses.map((s) => s.progress.connect)).toEqual([0, 0.35, 0.6, 1]);
      expect(statuses.at(-1)).toMatchObject({ stage: "playing", detail: "In game" });
      expect(onEnd).not.toHaveBeenCalled();
    });

    it("can happen again on the map after", async () => {
      const { onEnd, steps } = await changing();
      IN.forEach((line) => fake.onLine(line));
      leave();
      fake.onLine("reconnecting...");
      IN.forEach((line) => fake.onLine(line));
      await frameEnds();
      expect(steps).toEqual(["started", "connected", "loaded", "started", "connected", "loaded"]);
      expect(onEnd).not.toHaveBeenCalled();
    });

    it("ends the match when the next map stops making progress", async () => {
      try {
        const { onEnd } = await changing(() => vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] }));
        fake.onLine("BUILD 4271 SERVER (0 CRC)");
        vi.advanceTimersByTime(STALL_MS - 1000);
        expect(onEnd).not.toHaveBeenCalled();
        vi.advanceTimersByTime(2000);
        expect(onEnd.mock.calls).toEqual([[CHANGE_STALLED]]);
      } finally {
        vi.useRealTimers();
      }
    });

    it("ends the match when the server turns the reconnect down, even for a full server", async () => {
      const { onEnd } = await changing();
      fake.onLine(REFUSED);
      fake.onLine(REFUSED);
      expect(onEnd.mock.calls).toEqual([["The server is full."]]);
      expect(fake.quit).toBe(1);
    });

    it("ends the match when the engine leaves the next map's server without a word", async () => {
      const { onEnd } = await changing();
      await frameEnds();
      fake.onLine("BUILD 4271 SERVER (0 CRC)");
      leave();
      await frameEnds();
      expect(onEnd.mock.calls).toEqual([["The connection to the server ended."]]);
    });

    it("ends the match when the server stops answering mid-change", async () => {
      const { onEnd, steps } = await changing();
      fake.onLine("Server connection timed out.");
      expect(onEnd.mock.calls).toEqual([["The server stopped answering."]]);
      expect(steps).toEqual(["started"]);
    });
  });

  it("doesn't watch the joining engine's packets", async () => {
    fake.answers = () => [];
    const onEnd = vi.fn();
    const join = joinServer({ ...options(), onEnd }).catch(() => {});
    await frameEnds();
    leave();
    await frameEnds();
    expect(onEnd).not.toHaveBeenCalled();
    fake.onLine("Host_Error: stopped");
    await join;
  });
});

it("takes only game data from the direct host and boots the site's engine", async () => {
  const { engine: modules, ...game } = ContentManifest.parse(manifest("de_dust2"));
  vi.stubGlobal("fetch", async () => Response.json(game));
  fake.answers = () => IN;
  expect(await joinServer({ ...options(), builds: { engine: modules, base: "build/", files: [] } })).toBe(engine);
});

describe("changing the picture in a running game", () => {
  it("sends the latest brightness and gamma once per frame", async () => {
    const { setPicture } = await import("./session");
    const sent: string[] = [];
    const engine = { Cmd_ExecuteString: (c: string) => sent.push(c) } as unknown as Parameters<typeof setPicture>[0];
    const frames: (() => void)[] = [];
    const frame = (run: () => void) => void frames.push(run);
    setPicture(engine, { brightness: 0.5, gamma: 2 }, frame);
    setPicture(engine, { brightness: 0.7, gamma: 2.5 }, frame);
    expect(frames).toHaveLength(1);
    expect(sent).toEqual([]);
    frames[0]!();
    expect(sent).toEqual(["brightness 0.7", "gamma 2.5"]);
    setPicture(engine, { brightness: 1, gamma: 3 }, frame);
    expect(frames).toHaveLength(2);
  });
});
