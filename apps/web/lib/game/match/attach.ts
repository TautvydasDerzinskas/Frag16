// Connects a running engine to the in-game screens: hooks the server's HUD messages into a MatchStore, hides the
// parts of the game's own HUD that our screens replace, and sends the player's picks back as console commands.
import type { Booted, Engine } from "../engine/boot";
import { playerSource, type PlayerSource } from "../engine/players";
import { hookUserMessages, type MessageHooks, type MessageListener } from "../engine/userMessages";
import { decode, MessageReader, type MessageName } from "./messages";
import { MatchStore } from "./store";
import { decodeTga } from "./tga";
import { ULTIMATE_ICONS } from "./war3";
import { isZombieSlot } from "./zombie";

/** HideWeapon bits the game's HUD obeys: health and armour (8), round timer (16), money (32). */
export const HIDE_STOCK_HUD = 8 | 16 | 32;
/** Status icons our HUD draws instead of the game. */
const OUR_ICONS = new Set(["c4", "buyzone", "defuser"]);

export type MatchLink = {
  store: MatchStore;
  players: PlayerSource | undefined;
  /** Runs a console command, as if typed in the game's console. */
  command(text: string): void;
  hooked: string[];
  /** A game image (TGA, from the game files) as a URL for <img>; undefined if the game files lack it. */
  image(path: string): Promise<string | undefined>;
};

async function loadImage(engine: Engine, path: string): Promise<string | undefined> {
  try {
    const { width, height, data } = decodeTga(engine.em!.FS.readFile(`/rodir/${path}`) as Uint8Array);
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d")!.putImageData(new ImageData(data, width, height), 0, 0);
    return URL.createObjectURL(await canvas.convertToBlob({ type: "image/png" }));
  } catch {
    return undefined;
  }
}

/** Whether our screens replace what the game would draw for this message, so the game shouldn't draw it. */
export function replacedByUs(store: MatchStore, name: MessageName, bytes: Uint8Array): boolean {
  if (name === "StatusIcon") {
    const { icon } = decode.StatusIcon(new MessageReader(bytes));
    // War3FT's ultimate icon, once the HUD's War3FT panel shows the ultimate instead.
    return OUR_ICONS.has(icon) || (ULTIMATE_ICONS.has(icon) && store.get().war3 !== null);
  }
  // The game draws the status line where our health and armour are; the HUD shows it above them.
  if (name === "StatusText") return true;
  // Zombie Plague's numbers are for our HUD only.
  if (name === "StatusValue") return isZombieSlot(decode.StatusValue(new MessageReader(bytes)).index);
  // On a Zombie Plague server the HUD's feed shows every death, with infections among them, in the game's corner.
  if (name === "DeathMsg") return store.get().zombie !== null;
  // A menu our screens show (the store has just taken it): the game's own would sit on top of ours.
  if (name === "ShowMenu" || name === "VGUIMenu") return store.get().menu !== null || store.get().pendingMenu !== "";
  return false;
}

export function attachMatch(booted: Booted): MatchLink {
  const { runtime, engine } = booted;
  if (!runtime) throw new Error("The engine started without its runtime.");
  const store = new MatchStore();
  let hooks: MessageHooks | undefined;
  const hideStock = () => hooks?.inject("HideWeapon", Uint8Array.of(HIDE_STOCK_HUD));

  const listeners: Record<string, MessageListener> = {};
  for (const name of Object.keys(decode) as MessageName[]) {
    listeners[name] = (bytes) => {
      if (name === "HideWeapon") {
        // The server shows and hides parts of the HUD with this; ours stay hidden whatever it asks.
        bytes[0] = bytes[0]! | HIDE_STOCK_HUD;
        return true;
      }
      store.dispatch({ name, data: decode[name](new MessageReader(bytes)) } as Parameters<MatchStore["dispatch"]>[0]);
      return !replacedByUs(store, name, bytes);
    };
  }
  // A new life or a new connection resets the game's HUD, which shows its own health and money again.
  listeners.ResetHUD = () => void queueMicrotask(hideStock);
  listeners.InitHUD = () => void queueMicrotask(hideStock);

  hooks = hookUserMessages(runtime, listeners, (error) => console.warn("[game] HUD message:", error));
  hideStock();
  const images = new Map<string, Promise<string | undefined>>();
  return {
    store,
    players: playerSource(runtime),
    command: (text) => engine.Cmd_ExecuteString(text),
    hooked: hooks.hooked,
    image(path) {
      let url = images.get(path);
      if (!url) images.set(path, (url = loadImage(engine, path)));
      return url;
    },
  };
}
