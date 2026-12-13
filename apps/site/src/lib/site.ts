// Where the site's links go: the repository, its releases and the sponsor pages, and the site's own sections.

export const REPO = "https://github.com/TautvydasDerzinskas/Frag16";
export const RELEASES = `${REPO}/releases`;
export const SPONSOR = "https://github.com/sponsors/TautvydasDerzinskas";
export const COFFEE = "https://buymeacoffee.com/TautvydasDerzinskas";
export const IMAGE = "ghcr.io/tautvydasderzinskas/frag16-server";
export const CLIENT = "https://github.com/FWGS/cs16-client#installation";

/** The registry's list (`REGISTRY_PATH` in @frag16/protocol), written out so the pages don't bundle Zod. */
export const LIST_PATH = "/api/servers";

/** The installers keep their file names on every release, so `latest/download/` always fetches the newest. */
const latest = (file: string) => `${RELEASES}/latest/download/${file}`;

export type Download = { os: string; detail: string; href: string; file?: string };

export const DOWNLOADS: readonly Download[] = [
  {
    os: "Windows",
    detail: "x64 installer",
    href: latest("frag16-server-windows-x64.exe"),
    file: "frag16-server-windows-x64.exe",
  },
  {
    os: "macOS",
    detail: "Apple Silicon",
    href: latest("frag16-server-macos-arm64.dmg"),
    file: "frag16-server-macos-arm64.dmg",
  },
  {
    os: "Linux",
    detail: "x64 AppImage",
    href: latest("frag16-server-linux-x64.AppImage"),
    file: "frag16-server-linux-x64.AppImage",
  },
  { os: "Docker", detail: "One container", href: "/host/#docker" },
];

export type Section = "home" | "servers" | "host" | "docs";

export const TABS: readonly { id: Section; label: string; href: string }[] = [
  { id: "home", label: "Home", href: "/" },
  { id: "servers", label: "Servers", href: "/servers/" },
  { id: "host", label: "Host a server", href: "/host/" },
  { id: "docs", label: "Docs", href: "/docs/" },
];
