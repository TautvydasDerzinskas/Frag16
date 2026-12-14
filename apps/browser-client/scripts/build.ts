// Builds the service (play.frag16.com) into dist/ or the folder given, which the Docker image runs:
//   server.mjs      the service (src/server), every module bundled in: `node server.mjs`
//   engine/         the engine's files from xash3d-fwgs (npm), which its manifests list
//   client/         the Counter-Strike client build, downloaded from jsDelivr and checked against its pins
//   base-files.txt  game files any match opens (packages/content)
// The page is built apart, into frag16.com's files (page.ts).
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { app, copyBuildFiles, repo } from "./builds";

const out = resolve(process.argv[2] ?? join(app, "dist"));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  entryPoints: [join(app, "src", "server", "main.ts")],
  outfile: join(out, "server.mjs"),
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node24",
  sourcemap: true,
  legalComments: "linked",
  // A bundled CommonJS module (ws) that requires one of Node's own finds `require` here.
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  // ws's optional native helpers; it works without them.
  external: ["bufferutil", "utf-8-validate"],
  logLevel: "warning",
});
copyFileSync(join(repo, "packages", "content", "data", "base-files.txt"), join(out, "base-files.txt"));
await copyBuildFiles(out);
console.log(`play service built in ${out}`);
