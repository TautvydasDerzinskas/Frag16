import type { ListedMode } from "@frag16/protocol";
import { WAR3_FRAME } from "./match/war3Art";

const scenes = {
  csdm: { name: "CSDM", image: "dead-heat.webp", frame: null },
  gungame: { name: "GunGame", image: "switchback.webp", frame: null },
  war3: { name: "War3FT", image: "winter-squad.webp", frame: WAR3_FRAME },
  zombie: { name: "Zombie Plague", image: "outbreak-squad.webp", frame: "quarantine.webp" },
};

// The desktop and self-hosted builds copy these alongside the map pictures and race portraits.
export const LOADING_FILES = [
  ...new Set(Object.values(scenes).flatMap(({ image, frame }) => (frame ? [image, frame] : [image]))),
];

/** Maps can be shared across modes. Only use a theme when the server or registry identifies it. */
export function loadingArt(mode: ListedMode | undefined, pictures: string | undefined) {
  if ((mode !== "csdm" && mode !== "war3" && mode !== "zombie" && mode !== "gungame") || pictures === undefined)
    return undefined;
  const { name, image, frame } = scenes[mode];
  const base = pictures.replace(/\/$/, "");
  return { mode, name, image: base + "/" + image, frame: frame && base + "/" + frame };
}
