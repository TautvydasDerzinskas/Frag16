// What the README shows: its three screenshot sections (Docker's control page, Frag16 Server's desktop app and Frag16's
// game client), each a slideshow with a thumbnail of every picture beside it, and the three cards under Installation.
// The pictures are the site's own (apps/site/src/assets/shots), so the README and frag16.com show the same screens.

/** Where the site keeps its screenshots, from the repository's root. */
export const SHOTS = "apps/site/src/assets/shots";

/** Where the README's own images go, from the repository's root. */
export const ART = "docs/assets/readme";

export type System = "Windows" | "macOS" | "Linux";

/** What a picture is shown in: a browser, an app's window on its system, or nothing (the game, full screen). */
export type Frame =
  | { kind: "browser"; address: string }
  | { kind: "window"; os: System; title: string; inset?: boolean }
  | { kind: "screen" };

export type Slide = {
  /** The thumbnail's file name, without the section or extension. */
  id: string;
  /** The screenshot, under SHOTS. */
  shot: string;
  /** The caption's first words, in the section's colour or the game mode's. */
  label: string;
  /** Beside the label: the system, or the map. */
  tag?: string;
  /** The caption's sentence. */
  text: string;
  frame: Frame;
  /** The label's colour, where it isn't the theme's gold (a game mode's). */
  color?: string;
};

export type SectionId = "docker" | "server-app" | "client";

export type Section = {
  id: SectionId;
  /** The README's heading over it. */
  heading: string;
  /** The slideshow's alt text. */
  alt: string;
  /** Width over height of the slideshow's stage, where each picture sits in its frame. */
  stage: number;
  /** Width over height of the thumbnails. */
  thumb: number;
  /** Thumbnails a row, beside the slideshow. */
  columns: number;
  slides: Slide[];
};

const CONTROL: Frame = { kind: "browser", address: "192.168.1.20:8080" };
const GAME: Frame = { kind: "screen" };

/** Game modes' colours, from the theme (packages/theme/scss/_tokens.scss). */
const MODE = { classic: "#d2c35c", zombie: "#8edb5a", war3: "#b79cf0" } as const;

const control = (id: string, label: string, text: string): Slide => ({
  id,
  shot: `control/${id}.webp`,
  label,
  text,
  frame: CONTROL,
});

export const SECTIONS: Section[] = [
  {
    id: "docker",
    heading: "Docker: the control page",
    alt: "The control page, a screen at a time: Servers, Server, Console, Players, Maps, Plugins, Settings and Play",
    stage: 16 / 10,
    thumb: 16 / 10,
    columns: 2,
    slides: [
      control("servers", "Servers", "Every server in the container, with its map, players and port"),
      control("server", "Server", "Change the map live; players, uptime and the console's latest lines"),
      control("console", "Console", "The live console, and any server command"),
      control("players", "Players", "Who's on, their role and score; kick, ban or make someone an admin"),
      control("maps", "Maps", "The map rotation, in order, with minutes for each map"),
      control("plugins", "Plugins", "Ultimate Sounds, StatsX, vote kick and the game modes, one switch each"),
      control("settings", "Settings", "Name, starting map, players, game rules, bots and admins"),
      control("play", "Play", "Play it in a browser tab, after choosing a name, spray, crosshair and graphics"),
    ],
  },
  {
    id: "server-app",
    heading: "Server app",
    alt: "Frag16 Server's desktop app on Windows, macOS and Linux: the Server tab, Plugins and Bots",
    stage: 4 / 3,
    thumb: 4 / 3,
    columns: 1,
    slides: [
      {
        id: "server",
        shot: "apps/server-windows.webp",
        label: "Server",
        tag: "Windows",
        text: "Online on de_dust2 with 12 bots: uptime, the next map and the console",
        frame: { kind: "window", os: "Windows", title: "Frag16 Server" },
      },
      {
        id: "plugins",
        shot: "apps/server-macos.webp",
        label: "Plugins",
        tag: "macOS",
        text: "Ultimate Sounds, StatsX, vote kick and the game modes, one switch each",
        frame: { kind: "window", os: "macOS", title: "Frag16 Server", inset: true },
      },
      {
        id: "bots",
        shot: "apps/server-linux.webp",
        label: "Bots",
        tag: "Linux",
        text: "Bots fill the server to 12 and leave as people join; their skill and team",
        frame: { kind: "window", os: "Linux", title: "Frag16 Server" },
      },
    ],
  },
  {
    id: "client",
    heading: "Game client",
    alt: "Frag16's game client: profiles, a profile's settings and frag16.com's servers, then Classic, Zombie Plague and Warcraft 3 in game",
    stage: 16 / 10,
    thumb: 16 / 10,
    columns: 2,
    slides: [
      {
        id: "profiles",
        shot: "apps/client-macos.webp",
        label: "Who's playing?",
        tag: "macOS",
        text: "Each player on the computer has a profile: pick yours, then Next",
        frame: { kind: "window", os: "macOS", title: "Frag16" },
      },
      {
        id: "profile-settings",
        shot: "apps/client-linux.webp",
        label: "Profile settings",
        tag: "Linux",
        text: "A profile's spray, crosshair, controls and graphics",
        frame: { kind: "window", os: "Linux", title: "Frag16" },
      },
      {
        id: "servers",
        shot: "apps/client-windows.webp",
        label: "Servers",
        tag: "Windows",
        text: "Every server on frag16.com, by game mode, with its ping",
        frame: { kind: "window", os: "Windows", title: "Frag16" },
      },
      {
        id: "classic-mega-kill",
        shot: "game/classic-mega-kill.webp",
        label: "Classic",
        tag: "de_dust2",
        text: "Ultimate Sounds calls a mega kill as a teammate fires an M4A1",
        frame: GAME,
        color: MODE.classic,
      },
      {
        id: "classic-bomb-planted",
        shot: "game/classic-bomb-planted.webp",
        label: "Classic",
        tag: "de_dust2",
        text: "The bomb is planted at A, dual Elites drawn",
        frame: GAME,
        color: MODE.classic,
      },
      {
        id: "classic-multi-kill",
        shot: "game/classic-multi-kill.webp",
        label: "Classic",
        tag: "de_dust2",
        text: "A multi kill, a Steyr AUG and the round timer counting the bomb",
        frame: GAME,
        color: MODE.classic,
      },
      {
        id: "zombie-infected",
        shot: "game/zombie-infected.webp",
        label: "Zombie Plague",
        text: "You're infected: choose a zombie class",
        frame: GAME,
        color: MODE.zombie,
      },
      {
        id: "zombie-night-vision",
        shot: "game/zombie-night-vision.webp",
        label: "Zombie Plague",
        text: "Zombies charge the last human, seen through night vision",
        frame: GAME,
        color: MODE.zombie,
      },
      {
        id: "war3-killing-spree",
        shot: "game/war3-killing-spree.webp",
        label: "Warcraft 3",
        text: "A killing spree wins the round, and the Orcish Horde earns 20 XP",
        frame: GAME,
        color: MODE.war3,
      },
      {
        id: "war3-select-race",
        shot: "game/war3-select-race.webp",
        label: "Warcraft 3",
        text: "Choosing a race: Undead, Human, Orc or Night Elf, or a hero",
        frame: GAME,
        color: MODE.war3,
      },
    ],
  },
];

/** Part of a picture, as shares of its width and height: from `x`, `y`, `width` wide and as tall as its place needs. */
export type Focus = { x: number; y: number; width: number };

/** A card's drawn sign, over a dimmed picture: a padlock or a bell. */
export type Icon = "lock" | "bell";

/** Where in the README a card's row is: under Installation, or under Host with Docker. */
export type CardRow = "install" | "docker";

export type Card = {
  id: string;
  row: CardRow;
  /** Where the card leads, from the README. */
  href: string;
  kicker: string;
  title: string;
  alt: string;
  /** README pixels wide; three cards stand in a row at 263, two at 400. */
  width: number;
  /** Width over height of its picture. */
  stage: number;
  shot: string;
  /** The part of the picture it shows, large enough to read. */
  focus: Focus;
  /** A sign over the picture, which is then dimmed behind it. */
  icon?: Icon;
};

const INSTALL = { width: 263, stage: 16 / 10 };
const GUIDE = { width: 400, stage: 8 / 3 };

/**
 * The cards: under Installation, Docker's steps below them and each desktop app's page in docs/; under Host with
 * Docker, its guides to keeping the control page private and to updating.
 */
export const CARDS: Card[] = [
  {
    id: "docker",
    row: "install",
    href: "#host-with-docker",
    kicker: "Recommended · Self-hosted",
    title: "Host with Docker",
    alt: "Host with Docker: recommended. One container: up to 8 servers, the control page and browser play. The steps are below",
    ...INSTALL,
    shot: "control/server.webp",
    focus: { x: 0, y: 0, width: 0.56 },
  },
  {
    id: "server-app",
    row: "install",
    href: "docs/server-app.md",
    kicker: "Windows · macOS · Linux",
    title: "Frag16 Server app",
    alt: "Frag16 Server app for Windows, macOS and Linux: host from your own computer. Downloads and guide",
    ...INSTALL,
    shot: "apps/server-macos.webp",
    focus: { x: 0, y: 0, width: 0.66 },
  },
  {
    id: "client",
    row: "install",
    href: "docs/client-app.md",
    kicker: "Windows · macOS · Linux",
    title: "Frag16 game client",
    alt: "Frag16's game client for Windows, macOS and Linux: play any server on frag16.com. Downloads and guide",
    ...INSTALL,
    shot: "game/classic-mega-kill.webp",
    focus: { x: 0.05, y: 0, width: 0.9 },
  },
  {
    id: "private",
    row: "docker",
    href: "docs/control-page-private.md",
    kicker: "Before you share port 8080",
    title: "Keep the control page private",
    alt: "Keep the control page private: it has no sign-in. An SSH tunnel, or a reverse proxy with HTTPS",
    ...GUIDE,
    shot: "control/servers.webp",
    focus: { x: 0, y: 0, width: 0.7 },
    icon: "lock",
  },
  {
    id: "updates",
    row: "docker",
    href: "docs/updating-and-settings.md",
    kicker: "New releases · Variables",
    title: "Updating and settings",
    alt: "Updating and settings: how Frag16 Server tells you about a new release, how to update, and the container's variables",
    ...GUIDE,
    shot: "control/server.webp",
    focus: { x: 0.3, y: 0, width: 0.7 },
    icon: "bell",
  },
];
