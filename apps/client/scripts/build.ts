// Builds the game client into dist/, what electron-builder packs:
//   main.mjs        the main process (src/main), ES modules: the map pack's fetcher it shares with Frag16 Server
//                   (apps/server/scripts/fetch-maps.ts) awaits at its top level, which CommonJS can't hold
//   preload.cjs     the preload (src/preload), CommonJS, as sandboxed preloads require
//   ui/             the pages: index.html (the launcher) and game.html (the game page), their scripts and styles, with
//                   the bundled packages' licences in *.LEGAL.txt, and maps/, the map pictures (apps/site/public/maps)
//   engine/         the engine's files from xash3d-fwgs (npm)
//   client/         the Counter-Strike client build, downloaded from jsDelivr and checked against its pins
//   base-files.txt  game files any match opens (packages/content)
import { copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { build, type BuildOptions, type Plugin } from "esbuild";
import * as sass from "sass";
import { CS16_VERSION, ENGINE_MODULES, EXTRA_PACKS, fetchClient } from "@frag16/content/node";
import { copyMapPictures } from "../../play/scripts/pictures";
import { PICTURES } from "../src/renderer/pictures";

const app = resolve(import.meta.dirname, "..");
const repo = resolve(app, "../..");
const dist = join(app, "dist");
const ui = join(dist, "ui");

/** SCSS through Dart Sass, as Next.js compiles the web app's: CSS Modules (*.module.scss) as esbuild's local CSS. */
const scss: Plugin = {
  name: "scss",
  setup(context) {
    context.onLoad({ filter: /\.scss$/ }, ({ path }) => ({
      contents: sass.compile(path, { loadPaths: [join(repo, "node_modules")], style: "compressed" }).css,
      loader: path.endsWith(".module.scss") ? "local-css" : "css",
      resolveDir: dirname(path),
    }));
  },
};

/** next/link without Next.js: a plain link, as the play page has it (apps/play/src/page/link.tsx). */
const plainLinks: Plugin = {
  name: "plain-links",
  setup(context) {
    context.onResolve({ filter: /^next\/link$/ }, () => ({
      path: join(repo, "apps", "play", "src", "page", "link.tsx"),
    }));
  },
};

const common: BuildOptions = { bundle: true, sourcemap: true, logLevel: "warning" };
// Electron 45 runs Node 22 and Chromium 140.
const node: BuildOptions = {
  ...common,
  platform: "node",
  target: "node22",
  external: ["electron"],
  legalComments: "none",
};

/** A page's script, with its CSS beside it. */
const page = (entry: string, outfile: string): BuildOptions => ({
  ...common,
  entryPoints: [join(app, "src", "renderer", entry)],
  outfile,
  format: "esm",
  platform: "browser",
  target: "chrome140",
  minify: true,
  legalComments: "linked",
  // React's automatic runtime, as tsconfig.json says, for the files a plugin swaps in too (link.tsx).
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [scss, plainLinks],
});

rmSync(dist, { recursive: true, force: true });
mkdirSync(ui, { recursive: true });
const pages = [["game/main.tsx", "game.js", "game.html"]] as const;
const launcher = join(app, "src", "renderer", "launcher", "main.tsx");
await Promise.all([
  build({
    ...node,
    entryPoints: [join(app, "src", "main", "main.ts")],
    outfile: join(dist, "main.mjs"),
    format: "esm",
    // A bundled CommonJS module that requires one of Node's own finds `require` here.
    banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
  }),
  build({
    ...node,
    entryPoints: [join(app, "src", "preload", "preload.ts")],
    outfile: join(dist, "preload.cjs"),
    format: "cjs",
  }),
  ...pages.map(([entry, script]) => build(page(entry, join(ui, script)))),
  // The launcher's screens come once their look is chosen (design/game-client.html).
  ...(existsSync(launcher) ? [build(page("launcher/main.tsx", join(ui, "launcher.js")))] : []),
]);
for (const [, , html] of pages) copyFileSync(join(app, "src", "renderer", html), join(ui, html));
if (existsSync(launcher)) copyFileSync(join(app, "src", "renderer", "index.html"), join(ui, "index.html"));
copyMapPictures(join(repo, "apps", "site", "public", "maps"), join(ui, PICTURES));
copyFileSync(join(repo, "packages", "content", "data", "base-files.txt"), join(dist, "base-files.txt"));

// The engine's and the client's files, in the folders the main process reads them from (src/main/host.ts).
const vendor = join(repo, ".cache", "vendor", `cs16-client@${CS16_VERSION}`);
await fetchClient(vendor);
const from = {
  engine: dirname(createRequire(join(repo, "apps", "play", "package.json")).resolve("xash3d-fwgs/xash.wasm")),
  client: vendor,
};
for (const file of [...Object.values(ENGINE_MODULES), ...Object.values(EXTRA_PACKS)]) {
  const target = join(dist, file.from, file.path);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(from[file.from], file.path), target);
}
console.log(`game client built in ${dist}`);
