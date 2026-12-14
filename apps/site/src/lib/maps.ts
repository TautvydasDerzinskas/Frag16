// The server list's map thumbnails, and the name tile a map without a picture gets. Which maps have pictures is the
// manifest in @frag16/protocol/maps, which the game's loading screen reads too; the site serves the files from
// `public/maps/`.

/** Where the site serves map pictures from. */
export const PICTURES = "/maps";

/** The thumbnail's size on the list, in CSS pixels: fixed, so a row never moves when its picture loads. */
export const THUMB = { width: 48, height: 30 } as const;

/** A map without a picture gets a name tile: its type from the prefix (@frag16/protocol/mapKind), and its name. */
export { type MapKind, type NameTile, nameTile } from "@frag16/protocol/mapKind";
