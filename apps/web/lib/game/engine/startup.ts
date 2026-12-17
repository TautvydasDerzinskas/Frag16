// The console commands that start a join once the engine is running. Pure, so the order and settings are testable.
import { passwordProblem } from "../setup/profiles";

/**
 * The game's HUD scale for a screen of `pixelRatio` device pixels per CSS pixel. The engine renders at the screen's
 * full resolution (vid_highdpi), where its own HUD (ammunition, chat, radio lines, the kill feed) would be drawn pixel
 * for pixel: half the size of ours, which is laid out in CSS pixels, on a Retina screen. Scaled by the pixel ratio,
 * it is drawn on a screen the size of the page, so both HUDs match. Times `size`, the HUD's size for the picture
 * (lib/game/hudSize.ts), it grows with ours on a big screen. Two decimals, as `hud_scale` takes them.
 */
export function hudScale(pixelRatio: number, size = 1): number {
  const ratio = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  const grow = Number.isFinite(size) && size > 0 ? size : 1;
  return Math.round(ratio * grow * 100) / 100;
}

/**
 * Keys bound unlike the game's defaults (gfx/shell/kb_def.lst), set at every join since the engine saves binds between
 * visits. C crouches, as in most browser games: on the game's own crouch key, Ctrl, crouching forward is Ctrl+W, which
 * closes the browser tab, and a page can't stop it. The report radio menu moves from C to V, which the game leaves free.
 */
export const KEY_BINDS: readonly { key: string; command: string }[] = [
  { key: "c", command: "+duck" },
  { key: "v", command: "radio3" },
];

// Public hosts omit local configuration files. The bare engine has arrow keys but lacks
// the game's letter and slot bindings. Supply those here without downloading executable configs.
const DEFAULT_CONTROLS = [
  "bind w +forward",
  "bind a +moveleft",
  "bind s +back",
  "bind d +moveright",
  "bind CTRL +duck",
  "bind SHIFT +speed",
  "bind SPACE +jump",
  "bind e +use",
  "bind r +reload",
  "bind g drop",
  "bind q lastinv",
  "bind MWHEELUP invprev",
  "bind MWHEELDOWN invnext",
  "bind [ invprev",
  "bind ] invnext",
  ...Array.from({ length: 10 }, (_, i) => `bind ${(i + 1) % 10} slot${i + 1}`),
  "bind b buy",
  "bind o buyequip",
  "bind , buyammo1",
  "bind . buyammo2",
  "bind m chooseteam",
  "bind h +commandmenu",
  "bind i showbriefing",
  "bind n nightvision",
  'bind f "impulse 100"',
  'bind t "impulse 201"',
  "bind z radio1",
  "bind x radio2",
  "bind k +voicerecord",
];

/** The most bytes a second the client asks the server for; the server caps it at its own sv_maxrate. */
export const RATE = 100_000;

/** Seconds the engine's HTTP download waits for a file before it asks the server for it instead. */
export const HTTP_TIMEOUT = 2;

export type JoinCommandOptions = {
  /** In-game name, already validated. */
  name: string;
  address: string;
  /** Device pixels per CSS pixel the engine draws at. */
  pixelRatio?: number;
  /** The HUD's size for the game picture (lib/game/hudSize), which the game's own HUD grows by too. */
  hudSize?: number;
  /** This browser's, or this player profile's, secret for the server's admin plugin (lib/game/adminKey). */
  adminKey?: string;
  /** The player profile's password, for the admin plugin's name and password admins (lib/game/setup/profiles). */
  adminPassword?: string;
  /** Whether the loader installed the game configuration that normally supplies controls. */
  hasGameConfig?: boolean;
  /** The player's own settings (lib/game/setup), run after ours so they win. */
  settings?: readonly string[];
};

/** Commands to run, in order, to join a server. */
export function joinCommands({
  name,
  address,
  pixelRatio = 1,
  hudSize = 1,
  adminKey,
  adminPassword,
  hasGameConfig,
  settings = [],
}: JoinCommandOptions): string[] {
  return [
    // The loader put the manifest's files on disk; the engine's own downloader fills any gap (a stock file a plugin
    // precaches, say). Turned off, a gap sends its resource check into a loop that runs out of memory.
    "cl_allowdownload 1",
    // The in-memory download adapter answers the engine's HTTP requests from game content. If a file stalls,
    // ask the game server for it after two seconds instead of blocking the join for the default 45 seconds.
    `http_timeout ${HTTP_TIMEOUT}`,
    // The engine runs in developer mode so its log names what it's doing (see console.ts), and that mode prints its
    // warnings over the game as notify lines. This hides them; the log still gets them. (Its debug lines at the top
    // right, such as "delta frame is too old", aren't notify lines and still show in developer mode.)
    "con_notifytime 0",
    // Xash briefly draws its build in the bottom corner on focus and restore, even with notify lines off.
    "scr_drawversion 0",
    // Xash starts sliding its loading console away just as we uncover the game. Give it enough speed to clear
    // the whole screen in one frame, even at high refresh rates. Zero leaves the console open.
    "scr_conspeed 10000000",
    // The renderer asks the GPU for errors around each pass of every frame it draws (ten times a frame). In a browser
    // each ask waits for the GPU to finish all it was given, and a fight gives it more, so frames slowed most in fights.
    "gl_check_errors 0",
    // The client's default (25,000 bytes a second) is less than a crowded fight sends at 60 updates a second, and
    // the server then holds updates back, so players stutter and warp.
    `rate ${RATE}`,
    // A number key switches straight to that slot's weapon, without the weapon menu in between.
    "hud_fastswitch 1",
    // The radio menus (Z, X, V) as the text menus they are. With this on, cs16-client swaps them for touch-screen
    // buttons, which a desktop never shows, so the radio keys opened nothing.
    "_extended_menus 0",
    ...(hasGameConfig ? [] : DEFAULT_CONTROLS),
    ...KEY_BINDS.map(({ key, command }) => `bind ${key} ${command}`),
    // The game's own HUD at the size of ours (set every time: the engine saves it between visits).
    `hud_scale ${hudScale(pixelRatio, hudSize)}`,
    `name "${name}"`,
    // Tells server plugins that our HUD draws their notices, so they can leave theirs out for us (Frag16 Server's
    // Zombie Plague does). Keys starting with "_" stay on the server; other players never see them.
    "setinfo _hud web",
    // How Frag16 Server's admin plugin knows us again (lib/game/adminKey): only its letters, so it can't end the
    // command.
    ...(adminKey && /^[\w-]+$/.test(adminKey) ? [`setinfo _oa "${adminKey}"`] : []),
    // A name and password admin: the plugin checks the name above and this password's hash. Only a password a quoted
    // console argument and the userinfo string can hold, as Frag16 Server's Settings › Admins takes them.
    ...(adminPassword !== undefined && passwordProblem(adminPassword) === undefined
      ? [`setinfo _pw "${adminPassword}"`]
      : []),
    ...settings,
    `connect ${address}`,
  ];
}
