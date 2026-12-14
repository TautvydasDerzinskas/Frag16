// The marks for each download: Docker's, Windows', Apple's (Simple Icons 16.41, CC0) and a penguin drawn for Linux
// (design/site-slides-downloads.html, part 4, option I). They only say which system a download is for. Each is the inside
// of an <svg viewBox="0 0 24 24">, in currentColor (components/Icon.astro).
import type { Download } from "./site";

export const ICONS = {
  docker:
    '<path fill="currentColor" d="M20.5 5A2.5 2.5 0 0 0 18 7.5 2.5 2.5 0 0 0 15.5 5H12v2a3 3 0 0 0 3 3h1.5v1.5H15A4.5 4.5 0 0 1 10.5 7V5H4a4 4 0 0 0-4 4v6a4 4 0 0 0 4 4h11a4 4 0 0 0 4-4v-5h2a3 3 0 0 0 3-3V5Z"/>',
  windows:
    '<path fill="currentColor" d="M0,0H11.377V11.372H0ZM12.623,0H24V11.372H12.623ZM0,12.623H11.377V24H0Zm12.623,0H24V24H12.623"/>',
  macos:
    '<path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/>',
  // A head with eyes and a beak cut out, a body with its belly cut out, and two feet.
  linux:
    '<g fill="currentColor" fill-rule="evenodd"><path d="M12 1.6a4.6 4.6 0 1 1 0 9.2a4.6 4.6 0 1 1 0-9.2ZM10.3 4.5a1.1 1.1 0 1 0 0 2.2a1.1 1.1 0 1 0 0-2.2ZM13.7 4.5a1.1 1.1 0 1 0 0 2.2a1.1 1.1 0 1 0 0-2.2ZM10.6 7.9h2.8L12 9.5Z"/><path d="M12 7.2a6.4 7.6 0 1 1 0 15.2a6.4 7.6 0 1 1 0-15.2ZM12 10.9a4 5.1 0 1 0 0 10.2a4 5.1 0 1 0 0-10.2Z"/><path d="M4.2 23c.4-2 1.9-3 3.6-2.7l1.2 2.3c-1.5.9-3.3 1-4.8.4ZM19.8 23c-.4-2-1.9-3-3.6-2.7l-1.2 2.3c1.5.9 3.3 1 4.8.4Z"/></g>',
} as const;

export type IconName = keyof typeof ICONS;

/** Each system's mark. */
export const SYSTEM_ICONS = { Windows: "windows", macOS: "macos", Linux: "linux" } as const satisfies Record<
  Download["os"],
  IconName
>;
