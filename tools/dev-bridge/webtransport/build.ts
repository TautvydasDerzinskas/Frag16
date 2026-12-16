import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { pagePolicy } from "../../../apps/browser-client/scripts/pageHtml";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { publishBuildFiles } from "../../../apps/browser-client/scripts/builds";

const here = import.meta.dirname;
const dir = resolve("apps/server/.runtime/webtransport");
mkdirSync(dir, { recursive: true, mode: 0o700 });
cpSync(resolve("apps/server/dist-web/direct"), join(dir, "direct"), { recursive: true });
await build({
  entryPoints: [join(here, "host.ts"), join(here, "linux.ts")],
  outdir: dir,
  platform: "node",
  bundle: true,
  format: "esm",
  target: "node24",
  external: ["@fails-components/webtransport"],
  banner: {
    js: 'import {createRequire as makeRequire} from "node:module";const require=makeRequire(import.meta.url);',
  },
});
const site = join(dir, "site");
const builds = await publishBuildFiles(join(site, "build"));
await build({
  entryPoints: [join(here, "page.ts")],
  outfile: join(site, "page.js"),
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "es2022",
  define: { FRAG16_BUILDS: JSON.stringify(builds) },
});
writeFileSync(
  join(site, "index.html"),
  '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    pagePolicy() +
    '"><title>Frag16 WebTransport test</title><canvas width="960" height="540" tabindex="0"></canvas><pre></pre><script type="module" src="/page.js"></script>',
);
