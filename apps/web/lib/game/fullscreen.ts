// Full screen for the game, and Esc inside it. A browser leaves full screen on Esc before the page hears the key, so
// Esc closing a screen of ours (the admin bar, a menu) or opening the Esc menu dropped the player out of full screen.
// Where the browser has the Keyboard Lock API (Chrome, Edge and Opera on a computer), entering full screen from the page
// locks Esc to it: a press reaches our key handlers like any other key, and holding it down for two seconds still
// leaves full screen, as the browser says on the way in. Elsewhere (Firefox, Safari) Esc still leaves full screen,
// unheard; the game screen then opens its Esc menu, since the player was most likely after a menu. Platform code with
// the document and the keyboard passed in, so it is unit tested.

/** The Keyboard Lock API (navigator.keyboard), which TypeScript's DOM library leaves out. */
export type KeyboardLock = { lock(keys?: string[]): Promise<void>; unlock(): void };

export type FullscreenHost = {
  document: {
    readonly fullscreenElement: Element | null;
    exitFullscreen(): Promise<void>;
    readonly documentElement: { requestFullscreen(): Promise<void> };
    addEventListener(type: "fullscreenchange", listener: () => void): void;
  };
  /** navigator.keyboard, where the browser has it. */
  keyboard?: KeyboardLock;
};

/** The keys the page keeps in full screen. */
export const LOCKED_KEYS = ["Escape"];

export type Fullscreen = {
  /** Enters full screen with Esc locked to the page, or leaves it. The browser allows it only from a click or a key. */
  toggle(): Promise<void>;
  /**
   * Enters full screen with Esc locked to the page, unless the page is full screen already. The browser allows it only
   * from a click or a key; Frag16's game client gives its game page one as it opens. Refused, the page stays as it was.
   */
  enter(): Promise<void>;
  /** Esc is locked to the page now: a press of it stays with the page, and holding it down leaves full screen. */
  readonly locksEsc: boolean;
  /**
   * Calls `left` each time full screen ends, with whether `toggle` left it: false when the player left some other way
   * (Esc where it isn't locked, holding Esc where it is, the browser's own controls). `locked` says whether Esc was
   * locked to the page until then: a press of it couldn't have ended full screen, so holding it, or the browser's
   * controls, did. Returns the unsubscribe.
   */
  onLeave(left: (ours: boolean, locked: boolean) => void): () => void;
};

/** Full screen for a page; it watches the page's full screen from the start, for as long as the page lives. */
export function fullscreenControl(host: FullscreenHost): Fullscreen {
  const { document: doc, keyboard } = host;
  // Set as `toggle` asks to leave, and cleared as full screen ends, whoever listens.
  let leaving = false;
  let locked = false;
  const listeners = new Set<(ours: boolean, locked: boolean) => void>();
  doc.addEventListener("fullscreenchange", () => {
    if (doc.fullscreenElement) return;
    const ours = leaving;
    const wasLocked = locked;
    leaving = false;
    locked = false;
    for (const left of listeners) left(ours, wasLocked);
  });
  async function enter(): Promise<void> {
    if (doc.fullscreenElement) return;
    try {
      await doc.documentElement.requestFullscreen();
    } catch {
      return;
    }
    // Without the lock, Esc leaves full screen as it always has.
    await keyboard
      ?.lock(LOCKED_KEYS)
      .then(() => {
        locked = doc.fullscreenElement !== null;
      })
      .catch(() => {});
  }
  return {
    async toggle() {
      if (!doc.fullscreenElement) return enter();
      leaving = true;
      keyboard?.unlock();
      await doc.exitFullscreen().catch(() => {
        leaving = false;
      });
    },
    enter,
    get locksEsc() {
      return locked;
    },
    onLeave(left) {
      listeners.add(left);
      return () => {
        listeners.delete(left);
      };
    },
  };
}

let page: Fullscreen | undefined;

/** The page's own full screen: one for the whole page, so every caller shares whether `toggle` was leaving. */
export function pageFullscreen(): Fullscreen {
  page ??= fullscreenControl({
    document,
    keyboard: (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard,
  });
  return page;
}

/** Enters full screen, or leaves it (pageFullscreen().toggle). */
export const toggleFullscreen = (): Promise<void> => pageFullscreen().toggle();
