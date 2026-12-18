// For the file:// preview, run GAME_DATA_DIR=/path/to/game node --import tsx design/csdm-guns/pictures.ts.
// Only the local, ignored cache holds game pictures. The game itself reads the TGAs directly.
import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import sharp from "sharp";
import { GUN_GROUPS } from "../../apps/web/lib/game/match/csdm";
import { decodeTga } from "../../apps/web/lib/game/match/tga";

const root = resolve(import.meta.dirname, "../..");
const game = process.env.GAME_DATA_DIR ?? join(root, "apps/server/server-data");
const cache = join(root, ".cache/csdm-guns");
await mkdir(cache, { recursive: true });
for (const { guns } of GUN_GROUPS) {
  for (const { id, image } of guns) {
    const { data, width, height } = decodeTga(await readFile(join(game, image)));
    await sharp(data, { raw: { width, height, channels: 4 } }).png().toFile(join(cache, id + ".png"));
  }
}
