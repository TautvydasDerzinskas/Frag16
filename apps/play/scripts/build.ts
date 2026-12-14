// Builds the play folder Frag16 Server's Docker image serves at /play/ (apps/server/src/web/play.ts), into dist/ or the
// folder given:
//   host.cjs        the server side (src/server/host.ts), which Frag16 Server loads
//   page/           the page: index.html, play.js and play.css, with the bundled packages' licences in *.LEGAL.txt,
//                   and maps/, the map pictures for its loading screen (apps/site/public/maps)
//   engine/         the engine's files from xash3d-fwgs (npm)
//   client/         the Counter-Strike client build, downloaded from jsDelivr and checked against its pins
//   base-files.txt  game files any match opens (packages/content)
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { build } from "esbuild";
import { CS16_VERSION, ENGINE_MODULES, EXTRA_PACKS, fetchClient } from "@frag16/content/node";
import { PICTURES } from "../src/page/pictures";
import { LAYOUT } from "../src/server/host";
import { pageBundle } from "./page";
import { copyMapPictures } from "./pictures";

const app = resolve(import.meta.dirname, "..");
const repo = resolve(app, "../..");
const out = resolve(process.argv[2] ?? join(app, "dist"));

rmSync(out, { recursive: true, force: true });
const page = join(out, LAYOUT.page);
mkdirSync(page, { recursive: true });

await Promise.all([
  build(pageBundle(join(page, "play.js"))),
  build({
    entryPoints: [join(app, "src", "server", "host.ts")],
    outfile: join(out, "host.cjs"),
    bundle: true,
    format: "cjs",
    platform: "node",
    target: "node24",
    sourcemap: true,
    legalComments: "linked",
    // ws's optional native helpers; it works without them.
    external: ["bufferutil", "utf-8-validate"],
    logLevel: "warning",
  }),
]);
copyFileSync(join(app, "src", "page", "index.html"), join(page, "index.html"));
copyMapPictures(join(repo, "apps", "site", "public", "maps"), join(page, PICTURES));
copyFileSync(join(repo, "packages", "content", "data", "base-files.txt"), join(out, LAYOUT.baseList));

// The engine's and the client's files, in the folders the host reads them from (packages/content buildFiles).
const vendor = join(repo, ".cache", "vendor", `cs16-client@${CS16_VERSION}`);
await fetchClient(vendor);
const from = {
  engine: dirname(createRequire(join(app, "package.json")).resolve("xash3d-fwgs/xash.wasm")),
  client: vendor,
};
for (const file of [...Object.values(ENGINE_MODULES), ...Object.values(EXTRA_PACKS)]) {
  const target = join(out, LAYOUT[file.from], file.path);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(from[file.from], file.path), target);
}
console.log(`play page built in ${out}`);
