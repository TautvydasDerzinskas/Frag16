// Renders the pictures of every map the manifest lists (@frag16/protocol/maps) from a local game folder, into the
// folder frag16.com serves them from (the play page's build copies them from there too). It only reads the game
// folder: no game file is copied anywhere.
//   npm run map-pictures -- <game folder> [--pack <folder>] [--out <folder>] [--map <name>]...
// The game folder is the one with cstrike/ and valve/ in it, from a licensed copy of the game. --pack is Frag16's map
// pack (github.com/TautvydasDerzinskas/frag16-maps, or the build/map-pack folder Frag16 Server fetches it into), for
// the pack's maps: the folder with cstrike/ in it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { readMapInfo } from "@frag16/content";
import { MAP_PICTURES } from "@frag16/protocol/maps";
import { renderMap, TWEAKS } from "./pictures";

/** WADs every Counter-Strike map can use without naming them. */
const GAME_WADS = ["cstrike.wad", "halflife.wad", "liquids.wad", "decals.wad"];

function usage(message: string): never {
  console.error(
    `${message}\nUsage: npm run map-pictures -- <game folder> [--pack <folder>] [--out <folder>] [--map <name>]...`,
  );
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
const out = options.has("out")
  ? resolve(here, options.get("out")?.[0] ?? ".")
  : resolve(import.meta.dirname, "../../../apps/site/public/maps");
const pack = options.get("pack")?.map((folder) => resolve(here, folder, "cstrike")) ?? [];
const only = options.get("map");
const maps = Object.entries(MAP_PICTURES).filter(([map]) => !only || only.includes(map));
if (!maps.length) usage(`No map in the manifest matches ${only?.join(", ")}.`);

/** The game's own file, from cstrike/ or else valve/, else the map pack's, or undefined. */
function gameFile(name: string): Uint8Array | undefined {
  const folders = [join(game, "cstrike"), join(game, "valve"), ...pack];
  const file = folders.map((dir) => join(dir, name)).find((path) => existsSync(path));
  return file ? readFileSync(file) : undefined;
}

mkdirSync(out, { recursive: true });
let failed = 0;
const started = performance.now();
for (const [map, files] of maps) {
  const bsp = gameFile(join("maps", `${map}.bsp`));
  if (!bsp) {
    console.error(`${map}: no maps/${map}.bsp in ${game}`);
    failed++;
    continue;
  }
  const t0 = performance.now();
  const wadNames = [...new Set([...readMapInfo(bsp).wads, ...GAME_WADS])];
  const wads = (function* () {
    for (const name of wadNames) {
      const wad = gameFile(name);
      if (wad) yield wad;
    }
  })();
  const { pictures, faces, missing } = renderMap(bsp, wads, TWEAKS[map]);
  writeFileSync(join(out, files.thumb), pictures.thumb);
  writeFileSync(join(out, files.backdrop), pictures.backdrop);
  const kb = (bytes: Uint8Array) => `${Math.round(bytes.length / 102.4) / 10} KB`;
  console.log(
    `${map}: ${faces} faces, ${Math.round(performance.now() - t0)} ms, thumb ${kb(pictures.thumb)}, ` +
      `backdrop ${kb(pictures.backdrop)}${missing.length ? `, missing textures: ${missing.join(" ")}` : ""}`,
  );
}
console.log(`${maps.length - failed} maps in ${Math.round(performance.now() - started) / 1000} s, written to ${out}`);
if (failed) process.exit(1);
