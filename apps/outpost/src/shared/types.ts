// Types shared by the main process, the preload bridge and the renderer.

export type AmxxSettings = { enabled: boolean; plugins: string[] };

export type PoolEntry = { map: string; minutes: number };

/** Game rules a host can change, saved with the server and applied as console variables. */
export type Rules = {
  friendlyFire: boolean;
  /** Counter-terrorists may buy the tactical shield. Needs AMX Mod X: the game has no setting for it. */
  shield: boolean;
  /** The round timer counts down the planted bomb, which the game hides once it is planted. Needs AMX Mod X. */
  bombTimer: boolean;
  /** Moves players to even out the teams, which may differ by two at most. */
  teamBalance: boolean;
  /** Both teams, and the dead, hear everyone. */
  allTalk: boolean;
  flashlight: boolean;
  footsteps: boolean;
  /** Kicks players who kill teammates or hostages, and makes them sit out the next round. */
  kickTeamKillers: boolean;
  /** Whom dead players may watch: their own team through its players' eyes, their own team in any view, or anyone. */
  deadView: "eyes" | "team" | "any";
  /** Minutes, in quarter minutes. */
  roundTime: number;
  /** Seconds. */
  freezeTime: number;
  /** Minutes, in quarter minutes. */
  buyTime: number;
  startMoney: number;
};

/** Which team YaPB's bots join. */
export type BotTeam = "any" | "T" | "CT";

/** YaPB bots, saved with the server. */
export type Bots = {
  enabled: boolean;
  /** Bots join until the server has this many players, and one leaves each time a person joins. */
  fill: number;
  /** 0 to 4, Newbie to Godlike. */
  skill: number;
  /** No bots on an empty server: they come when a person joins and leave with the last one. */
  waitForPlayer: boolean;
  team: BotTeam;
};

export type Settings = {
  name: string;
  map: string;
  slots: number;
  port: number;
  /** Listens on every network interface, not only this computer. */
  lan: boolean;
  /** Listed on Xash3D's master servers and open to players on the internet. Needs `lan`. */
  listed: boolean;
  folder: string;
  rotate: boolean;
  pool: PoolEntry[];
  amxx: AmxxSettings;
  rules: Rules;
  bots: Bots;
};

export type Plugin = {
  id: string; name: string; description: string; required?: boolean; tier?: number
  /**
   * Files the plugin makes every client download (it precaches them), relative to the game folder: stock files
   * resolve in cstrike/ then valve/, others are the plugin's own. The web client's manifest lists them, so the game
   * never falls back to its own slow downloader. Measured from a browser join with the plugin on.
   */
  precache?: readonly string[]
  /** AMX Mod X modules it needs beyond the ones every server loads (csx, cstrike), loaded only where it runs. */
  modules?: readonly string[]
};

export type LogLevel = "info" | "error" | "success" | "output" | "input";

export type LogEntry = { time: number; level: LogLevel; message: string };

export type Player = { name: string; score: number; seconds: number };

export type ServerStatus = "Offline" | "Starting" | "Online" | "No response" | "Stopping" | "Failed";

/** What a server says about itself. `players` counts bots too. */
export type ServerInfo = { name: string; map: string; players: number; slots: number; bots?: number };

export type ServerState = Partial<ServerInfo> & {
  status: ServerStatus;
  error?: string;
  roster?: Player[];
  amxxLoaded?: boolean;
  unconfirmed?: string[];
  since?: number;
  next?: string;
  until?: number;
};

export type Snapshot = {
  settings: Settings;
  maps: string[];
  catalog: Plugin[];
  amxxAvailable: boolean;
  /** The installed game library doesn't fit the AMX Mod X build's gamedata, so its plugins can't read player data. */
  gamedataMismatch: boolean;
  installed: boolean;
  /** YaPB is in the engine folder. Engines installed before Outpost shipped bots lack it until installBots runs. */
  botsInstalled: boolean;
  address: string;
  state: ServerState;
  logs: LogEntry[];
  hasTray: boolean;
  gameData: GameData;
};

/** Valve's game data: whether the game folder holds it, whether this host can download it from Steam, and whether
 * it is downloading now. */
export type GameData = { found: boolean; steam: boolean; downloading: boolean };

/** A download's progress: its stage (downloading, verifying…) and bytes. */
export type Progress = { stage: string; done: number; total: number };

/** What the preload script exposes to the renderer as `window.outpost`. */
export type OutpostApi = {
  mac: boolean;
  /** The page runs in a browser, served by the Docker image's web server, not in the desktop app. */
  web: boolean;
  snapshot(): Promise<Snapshot>;
  browse(): Promise<string | undefined>;
  save(settings: Settings): Promise<Snapshot>;
  install(): Promise<Snapshot>;
  installBots(): Promise<Snapshot>;
  downloadGame(): Promise<Snapshot>;
  start(): Promise<void>;
  stop(): Promise<void>;
  command(text: string): Promise<void>;
  changeMap(map: string): Promise<void>;
  clear(): Promise<void>;
  copy(kind: "address" | "logs"): Promise<void>;
  hide(): Promise<unknown>;
  onState(callback: (state: ServerState) => void): void;
  onLog(callback: (entry: LogEntry) => void): void;
  onRefresh(callback: (snapshot: Snapshot) => void): void;
  /** A download's progress, then null when it ends. */
  onProgress(callback: (progress: Progress | null) => void): void;
};

/** IPC channels the renderer may invoke; each maps to an `OutpostApi` method of the same name. */
export const channels = ["snapshot", "browse", "save", "install", "installBots", "downloadGame", "start", "stop", "command", "changeMap", "clear", "copy"] as const;
