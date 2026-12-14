// The loading screen's map picture (@frag16/protocol/maps): which file, and which ones this page has shown already.
import { type MapPicture, mapPicture } from "@frag16/protocol/maps";

/** The map's full-screen picture under `pictures` (the folder the page serves them from), or none. */
export function backdropOf(map: string, pictures: string | undefined): MapPicture | undefined {
  return pictures === undefined ? undefined : mapPicture(map, "backdrop", pictures);
}

const shown = new Set<string>();

/**
 * Whether this page has shown the picture already. The setup window's backdrop and the loading screen are separate
 * views; the second shows a picture the first loaded at once, rather than fading it in again.
 */
export const wasShown = (src: string): boolean => shown.has(src);

export function markShown(src: string): void {
  shown.add(src);
}
