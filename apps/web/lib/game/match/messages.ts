// Decodes the Counter-Strike server's HUD messages (the formats ReGameDLL writes) into plain objects. Pure, so every
// format is unit tested.

/** Reads a message the way the client's handlers do: little-endian, strings up to their NUL. */
export class MessageReader {
  private at = 0;
  private readonly view: DataView;
  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  get done(): boolean {
    return this.at >= this.bytes.length;
  }
  byte(): number {
    return this.at < this.bytes.length ? this.bytes[this.at++]! : 0;
  }
  char(): number {
    return (this.byte() << 24) >> 24;
  }
  short(): number {
    if (this.at + 2 > this.bytes.length) return ((this.at = this.bytes.length), 0);
    const v = this.view.getInt16(this.at, true);
    this.at += 2;
    return v;
  }
  long(): number {
    if (this.at + 4 > this.bytes.length) return ((this.at = this.bytes.length), 0);
    const v = this.view.getInt32(this.at, true);
    this.at += 4;
    return v;
  }
  /** WRITE_COORD: a short in eighths of a unit. */
  coord(): number {
    return this.short() / 8;
  }
  string(): string {
    let end = this.at;
    while (end < this.bytes.length && this.bytes[end] !== 0) end++;
    const s = new TextDecoder().decode(this.bytes.subarray(this.at, end));
    this.at = Math.min(end + 1, this.bytes.length);
    return s;
  }
}

export type TeamName = "T" | "CT" | "SPECTATOR" | "UNASSIGNED";

/** TeamInfo and TeamScore spell teams as the game DLL does. */
export function teamName(raw: string): TeamName {
  const t = raw.toUpperCase();
  if (t.startsWith("TERRORIST") || t === "T") return "T";
  if (t === "CT" || t.startsWith("COUNTER")) return "CT";
  if (t.startsWith("SPEC")) return "SPECTATOR";
  return "UNASSIGNED";
}

export type ShowMenu = {
  keys: number;
  time: number;
  more: boolean;
  text: string;
  /** The words of a menu the server sends only the name of, such as "#RadioA" (withMenuWords in menu.ts). */
  words?: string;
};

export const decode = {
  Health: (r: MessageReader) => ({ health: r.byte() }),
  Battery: (r: MessageReader) => ({ armor: r.short() }),
  ArmorType: (r: MessageReader) => ({ helmet: r.byte() === 1 }),
  Money: (r: MessageReader) => ({ money: r.long() }),
  /** clip is -1 for weapons without one (knife, grenades), sent as 255. */
  CurWeapon: (r: MessageReader) => {
    const active = r.byte() !== 0;
    const weapon = r.byte();
    const clip = r.byte();
    return { active, weapon, clip: clip === 255 ? -1 : clip };
  },
  ItemStatus: (r: MessageReader) => ({ nightVision: (r.byte() & 1) !== 0 }),
  NVGToggle: (r: MessageReader) => ({ on: r.byte() !== 0 }),
  AmmoX: (r: MessageReader) => ({ ammo: r.byte(), count: r.byte() }),
  WeaponList: (r: MessageReader) => {
    const name = r.string();
    const ammo = r.char();
    r.byte();
    r.char();
    r.byte();
    const slot = r.byte();
    r.byte();
    return { name, ammo, slot, weapon: r.byte() };
  },
  ScoreInfo: (r: MessageReader) => {
    const player = r.byte();
    const frags = r.short();
    const deaths = r.short();
    r.short();
    return { player, frags, deaths, teamId: r.short() };
  },
  ScoreAttrib: (r: MessageReader) => {
    const player = r.byte();
    const flags = r.byte();
    return { player, dead: (flags & 1) !== 0, bomb: (flags & 2) !== 0, vip: (flags & 4) !== 0 };
  },
  TeamInfo: (r: MessageReader) => ({ player: r.byte(), team: teamName(r.string()) }),
  TeamScore: (r: MessageReader) => ({ team: teamName(r.string()), score: r.short() }),
  /** status 0 hides the icon, 1 shows it, 2 flashes it. */
  StatusIcon: (r: MessageReader) => ({ status: r.byte(), icon: r.string() }),
  RoundTime: (r: MessageReader) => ({ seconds: r.short() }),
  /**
   * Where the bomb is: dropped (sent to living terrorists) or planted (to everyone). ReGameDLL also sends a planted
   * one at 0, 0, 0, followed by BombPickup, to hide the round clock.
   */
  BombDrop: (r: MessageReader) => ({ x: r.coord(), y: r.coord(), z: r.coord(), planted: r.byte() === 1 }),
  /** Sent to everyone when a planted bomb is defused or explodes (and to terrorists when one picks up a dropped bomb). */
  BombPickup: () => ({}),
  /**
   * A teammate's position, for the radar: sent once a second while they move (64 units or more), and 0, 0, 0 for
   * everyone on free-for-all servers.
   */
  Radar: (r: MessageReader) => ({ player: r.byte(), x: r.coord(), y: r.coord(), z: r.coord() }),
  /** One part of a menu; `more` means the next ShowMenu continues the text. */
  ShowMenu: (r: MessageReader): ShowMenu => {
    const keys = r.short();
    const time = r.char();
    const more = r.byte() !== 0;
    return { keys, time, more, text: r.string() };
  },
  VGUIMenu: (r: MessageReader) => ({ menu: r.byte(), keys: r.short() }),
  DeathMsg: (r: MessageReader) => ({
    killer: r.byte(),
    victim: r.byte(),
    headshot: r.byte() !== 0,
    weapon: r.string(),
  }),
  HideWeapon: (r: MessageReader) => ({ flags: r.byte() }),
  /**
   * The game's progress bar, for planting and defusing the bomb (or a plugin's own wait): its length in seconds, 0 to
   * stop it. Sent to the player and to whoever watches them in first person. See keypad.ts.
   */
  BarTime: (r: MessageReader) => ({ seconds: r.short() }),
  /** The same, joined part-way: a spectator who starts watching a planter or defuser in first person. */
  BarTime2: (r: MessageReader) => ({ seconds: r.short(), percent: r.short() }),
  /** A status bar line: CS's target ID, or a plugin's text (War3FT's race and XP). See statusBar.ts. */
  StatusText: (r: MessageReader) => ({ line: r.byte(), text: r.string() }),
  /** A number the status bar text refers to (%i1, %p2 and so on). */
  StatusValue: (r: MessageReader) => ({ index: r.byte(), value: r.short() }),
  /** The health of the player a dead player or spectator watches, as it changes. */
  SpecHealth: (r: MessageReader) => ({ health: r.byte() }),
  /** The same, for a player the camera has just moved to. */
  SpecHealth2: (r: MessageReader) => ({ health: r.byte(), player: r.byte() }),
} satisfies Record<string, (r: MessageReader) => unknown>;

export type MessageName = keyof typeof decode;
export type Decoded<N extends MessageName> = ReturnType<(typeof decode)[N]>;
