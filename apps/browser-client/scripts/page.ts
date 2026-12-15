// Builds the web play page into the folder given, which frag16.com serves as /play/ (apps/site's build puts it in its
// dist/play):
//   index.html     the page, naming the service it plays through and its content security policy
//   play.js/.css   the page's script (src/page/main.tsx) and styles, with the bundled packages' licences in *.LEGAL.txt
//   build/         the engine's modules and the packs that ship with them, laid out as the content protocol's engine/
//                  and files/: the page's script runs that engine, so they come from this build (apps/web content/plan
//                  Builds). The map pictures are the site's own /maps/.
// FRAG16_SERVICE names the service (https://play.frag16.com); for development, http://localhost:8080 say.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { plainLinks, scss } from "../../play/scripts/page";
import { app, publishBuildFiles } from "./builds";
import { pageHtml, serviceOrigin } from "./pageHtml";

const out = process.argv[2];
if (!out) throw Error("Name the folder to build the page into: npm run page -- <folder>");
const target = resolve(out);
const service = serviceOrigin(process.env.FRAG16_SERVICE ?? "https://play.frag16.com");
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });

const builds = await publishBuildFiles(join(target, "build"));
await build({
  entryPoints: [join(app, "src", "page", "main.tsx")],
  outfile: join(target, "play.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  loader: { ".svg": "file" },
  target: ["chrome120", "firefox120", "safari17"],
  minify: true,
  // A public page: no source map, which would publish the code as written (LICENSE).
  sourcemap: false,
  legalComments: "linked",
  // React's automatic runtime, as tsconfig.json says, for the files a plugin swaps in too (link.tsx).
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"', FRAG16_BUILDS: JSON.stringify(builds) },
  plugins: [scss, plainLinks],
  logLevel: "warning",
});
const template = readFileSync(join(app, "src", "page", "index.html"), "utf8");
writeFileSync(join(target, "index.html"), pageHtml(template, service));
console.log(`play page built in ${target}, playing through ${service}`);
