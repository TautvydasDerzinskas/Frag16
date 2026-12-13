// The server list's map thumbnails, and the name tile a map without a picture gets. Which maps have pictures is the
// manifest in @frag16/protocol/maps, which the game's loading screen reads too; the site serves the files from
// `public/maps/`.

/** Where the site serves map pictures from. */
export const PICTURES = "/maps";

/** The thumbnail's size on the list, in CSS pixels: fixed, so a row never moves when its picture loads. */
export const THUMB = { width: 48, height: 30 } as const;

/** The map types the tile colours: bomb defusal, hostage rescue and assassination; any other prefix is "other". */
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
