// Regenerates data/base-files.txt from an engine file-open log (the engine test page's "Save file log",
// written to tools/dev-content/out/<map>-online.json after joining a real server and playing a round).
//   npm run base-list -w @outpost/content -- tools/dev-content/out/de_dust2-online.json
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { baseListFromLog } from "../src/select";

const here = dirname(fileURLToPath(import.meta.url));
const file = process.argv[2];
if (!file) throw new Error("Pass the path of a file-open log.");
const log = JSON.parse(readFileSync(resolve(process.cwd(), file), "utf8")) as { opened: string[] };
const list = baseListFromLog(log.opened);
const header = "# Game files any Counter-Strike match opens, from an engine file-open log (scripts/base-list.ts).\n";
writeFileSync(join(here, "../data/base-files.txt"), header + list.join("\n") + "\n");
console.log(`${list.length} paths written to data/base-files.txt`);
