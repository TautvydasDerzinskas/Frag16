// What a map's name says it is: its prefix, as CS 1.6 names maps ("de_dust2" is bomb defusal), for what stands in for
// a map with no pictures (design/radar-extras.html, 1A): the site's name tile and the game's loading screen.

/** The map types the tiles colour: bomb defusal, hostage rescue and assassination; any other prefix is "other". */
export type MapKind = "de" | "cs" | "as" | "other";

export type NameTile = {
  kind: MapKind;
  /** The prefix, as the tile's corner label: "DE", "FY"; empty for a map without one. */
  tag: string;
  /** The rest of the name: "dust2" for de_dust2. */
  name: string;
};

const KINDS: readonly MapKind[] = ["de", "cs", "as"];

/** What a map's name tile shows: its type from the prefix, and the name after it. */
export function nameTile(map: string): NameTile {
  const split = map.indexOf("_");
  const prefix = split > 0 ? map.slice(0, split).toLowerCase() : "";
  const name = split > 0 && split < map.length - 1 ? map.slice(split + 1) : map;
  if (!prefix || name === map) return { kind: "other", tag: "", name: map };
  return { kind: KINDS.find((kind) => kind === prefix) ?? "other", tag: prefix.toUpperCase(), name };
}

/** The common prefixes in words; others say nothing. */
const LABELS: Readonly<Record<string, string>> = {
  de: "Bomb defusal",
  cs: "Hostage rescue",
  as: "Assassination",
  es: "Escape",
  fy: "Fight yard",
  aim: "Aim map",
  awp: "AWP map",
  ka: "Knife arena",
  zm: "Zombie map",
};

/** What kind of map it is, in words, from its prefix: "Bomb defusal" for de_dust2; null for a prefix we don't know. */
export function mapKindLabel(map: string): string | null {
  const { tag } = nameTile(map);
  return LABELS[tag.toLowerCase()] ?? null;
}
