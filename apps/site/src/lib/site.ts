// Where the site's links go: the repository, its releases and the sponsor pages, and the site's own sections.

export const REPO = "https://github.com/TautvydasDerzinskas/Frag16";
export const RELEASES = `${REPO}/releases`;
export const SPONSOR = "https://github.com/sponsors/TautvydasDerzinskas";
export const COFFEE = "https://buymeacoffee.com/TautvydasDerzinskas";
export const IMAGE = "ghcr.io/tautvydasderzinskas/frag16-server";
/** Another way to join: a Xash3D FWGS client with CS16Client, and the player's own game files. */
export const XASH_CLIENT = "https://github.com/FWGS/cs16-client#installation";

/** The registry's list (`REGISTRY_PATH` in @frag16/protocol), written out so the pages don't bundle Zod. */
export const LIST_PATH = "/api/servers";

/** The installers keep their file names on every release, so `latest/download/` always fetches the newest. */
const latest = (file: string) => `${RELEASES}/latest/download/${file}`;

export type Download = { os: "Windows" | "macOS" | "Linux"; detail: string; href: string; file: string };
const installer = (os: Download["os"], detail: string, file: string): Download => ({
  os,
  detail,
  file,
  href: latest(file),
});

/** Frag16's main way to host, always listed first: one container, set up on the Host page. */
export const DOCKER = "/host/#docker";

/** Frag16 Server as a desktop app, after Docker (apps/server's electron-builder names). */
export const SERVER_APPS: readonly Download[] = [
  installer("Windows", "x64 installer", "frag16-server-windows-x64.exe"),
  installer("macOS", "Apple Silicon", "frag16-server-macos-arm64.dmg"),
  installer("Linux", "x64 AppImage", "frag16-server-linux-x64.AppImage"),
];

/** Frag16's game client, released with the server under the same version (apps/client's electron-builder names). */
export const CLIENT_APPS: readonly Download[] = [
  installer("Windows", "x64 installer", "frag16-client-windows-x64.exe"),
  installer("macOS", "Apple Silicon", "frag16-client-macos-arm64.dmg"),
  installer("Linux", "x64 AppImage", "frag16-client-linux-x64.AppImage"),
];

/** The Downloads page, opened on the visitor's system: the Play menus' "Download Frag16" goes here. */
export const CLIENT_DOWNLOADS = "/downloads/";

/**
 * The link that opens a server in Frag16's game client: `frag16://` and its address, `host:port` as the list gives it
 * (apps/client/src/main/link.ts reads it back, strictly).
 */
export const clientLink = (address: string): string => `frag16://${address}`;

/** The page that plays a server in this browser tab, through play.frag16.com (apps/browser-client). */
export const webLink = (address: string): string =>
  `/play/?server=${encodeURIComponent(address).replace(/%3A/gi, ":")}`;

export type Section = "home" | "servers" | "host" | "downloads" | "docs";

/** The site's sections, across the top. `more` follows the label where there's room: not on phones. */
export const TABS: readonly { id: Section; label: string; more?: string; href: string }[] = [
  { id: "home", label: "Home", href: "/" },
  { id: "servers", label: "Servers", href: "/servers/" },
  { id: "host", label: "Host", more: " a server", href: "/host/" },
  { id: "downloads", label: "Downloads", href: "/downloads/" },
  { id: "docs", label: "Docs", href: "/docs/" },
];
