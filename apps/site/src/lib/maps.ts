// Map pictures for the server list's thumbnails, and the name tile a map without one gets. No pictures ship yet:
// which pictures frag16.com may show is the owner's call (design/server-list-modes.html). One goes in
// `public/maps/`, at 96 × 60 for the list's 48 × 30 at twice the pixels, with an entry here.

/** The thumbnail's size on the list, in CSS pixels: fixed, so a row never moves when its picture loads. */
export const THUMB = { width: 48, height: 30 } as const;

export type MapPicture = {
  /** Under /maps/ on the site. */
  src: string;
};

/** Map name (lower case) to its picture. */
export const MAP_PICTURES: Readonly<Record<string, MapPicture>> = {};

/** The picture for a map, if it has one. Servers report the map's file name, in any case. */
export function mapPicture(map: string, pictures: Readonly<Record<string, MapPicture>> = MAP_PICTURES) {
  const key = map.toLowerCase();
  return Object.hasOwn(pictures, key) ? pictures[key] : undefined;
}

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
