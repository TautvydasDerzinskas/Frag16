// Renders the radar pictures of the stock maps and Frag16's map pack (or only the maps named) from local game folders,
// into the folder frag16.com serves the map pictures from (the play page's build copies them from there too), and
// writes where each lies into @frag16/protocol/radar's manifest, keeping the maps it didn't render. It only reads the
// game folders: no game file is copied anywhere.
//   npm run map-radar -- <game folder> [--pack <folder>]... [--out <folder>] [--map <name>]...
// The game folder is the one with cstrike/ and valve/ in it, from a licensed copy of the game. --pack is Frag16's map
// pack (github.com/TautvydasDerzinskas/frag16-maps, or the build/map-pack folder Frag16 Server fetches it into): the
// folder with cstrike/ in it.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readMapInfo } from "@frag16/content";
import { STOCK_MAPS } from "@frag16/protocol/maps";
import { RADAR_PLACEMENTS, radarFiles } from "@frag16/protocol/radar";
import { readLevel } from "./level";
import { drawRadar, encodeRadar, RADAR_TWEAKS, radarManifestSource, tweakedLevel } from "./radar";
import { loadTextures } from "./textures";

/** WADs every Counter-Strike map can use without naming them. */
const GAME_WADS = ["cstrike.wad", "halflife.wad", "liquids.wad", "decals.wad"];
const USAGE = "Usage: npm run map-radar -- <game folder> [--pack <folder>]... [--out <folder>] [--map <name>]...";

function usage(message: string): never {
  console.error(`${message}\n${USAGE}`);
  process.exit(2);
}

const args = process.argv.slice(2);
const options = new Map<string, string[]>();
const positional: string[] = [];
for (let i = 0; i < args.length; i++) {
  const arg = args[i]!;
  if (!arg.startsWith("--")) positional.push(arg);
  else if (args[i + 1] === undefined) usage(`${arg} needs a value.`);
  else options.set(arg.slice(2), [...(options.get(arg.slice(2)) ?? []), args[++i]!]);
}
// npm runs the script in the tool's folder; paths on the command line are from where npm was run.
const here = process.env.INIT_CWD ?? process.cwd();
const game = positional[0] ? resolve(here, positional[0]) : usage("Which game folder?");
const packs = (options.get("pack") ?? []).map((folder) => resolve(here, folder, "cstrike"));
const out = options.has("out")
  ? resolve(here, options.get("out")?.[0] ?? ".")
  : resolve(import.meta.dirname, "../../../apps/site/public/maps");
const manifest = resolve(import.meta.dirname, "../../../packages/protocol/src/radarPlacements.ts");
const folders = [join(game, "cstrike"), join(game, "valve"), ...packs];

/** A game file from the first folder that has it: the game's cstrike/, then valve/, then the packs'. */
function gameFile(name: string): Uint8Array | undefined {
  const file = folders.map((dir) => join(dir, name)).find((path) => existsSync(path));
  return file ? readFileSync(file) : undefined;
}

const packMaps = packs.flatMap((pack) =>
  existsSync(join(pack, "maps"))
    ? readdirSync(join(pack, "maps"))
        .filter((file) => file.toLowerCase().endsWith(".bsp"))
        .map((file) => file.slice(0, -4).toLowerCase())
    : [],
);
const maps = options.get("map") ?? [...new Set([...STOCK_MAPS, ...packMaps])];

const placements = { ...RADAR_PLACEMENTS };
let failed = 0;
const started = performance.now();
for (const map of maps) {
  const bsp = gameFile(join("maps", `${map}.bsp`));
  if (!bsp) {
    console.error(`${map}: no maps/${map}.bsp in ${folders.join(", ")}`);
    failed++;
    continue;
  }
  const t0 = performance.now();
  const level = tweakedLevel(readLevel(bsp), RADAR_TWEAKS[map]);
  const wads = [...new Set([...readMapInfo(bsp).wads, ...GAME_WADS])]
    .map(gameFile)
    .filter((wad): wad is Uint8Array => wad !== undefined);
  const { textures, missing } = loadTextures(bsp, new Set(level.faces.map((face) => face.texture)), wads);
  const image = drawRadar(level, textures);
  const { picture, mask } = encodeRadar(image);
  const files = radarFiles(map);
  writeFileSync(join(out, files.picture), picture);
  writeFileSync(join(out, files.mask), mask);
  placements[map] = image.placement;
  const { width, height, unitsPerPixel } = image.placement;
  const kb = (bytes: Uint8Array) => `${Math.round(bytes.length / 102.4) / 10} KB`;
  console.log(
    `${map}: ${width} × ${height} at ${unitsPerPixel} units a pixel, ${Math.round(performance.now() - t0)} ms, ` +
      `${kb(picture)} + mask ${kb(mask)}${missing.length ? `, missing textures: ${missing.join(" ")}` : ""}`,
  );
}
writeFileSync(manifest, radarManifestSource(placements));
console.log(`${maps.length - failed} maps in ${Math.round(performance.now() - started) / 1000} s, written to ${out}`);
if (failed) process.exit(1);
