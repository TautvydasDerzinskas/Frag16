// Scripts that have to run before the first paint, written into the page as inline classic scripts. Astro's own
// scripts are modules, which run once the page has been parsed and often painted, so a festive day's mark would
// show plain first. Each is bundled here with esbuild when the site builds and imported as text from
// `virtual:inline-script/<name>`, for `<script is:inline set:html={code}></script>`.
import path from "node:path";
import { build } from "esbuild";
import type { Plugin } from "vite";

const PREFIX = "virtual:inline-script/";

/** Script text made safe to sit inside `<script>…</script>`: nothing in it can end the tag or open a comment. In
 * minified code these can only be inside strings and patterns, where `<\/` and `<\x21` read the same (in a `u`
 * pattern too). */
export const inlineSafe = (code: string): string =>
  code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\x21--");

/** A script bundled to run as it stands: one minified IIFE, safe inline. Returns the files it was built from too. */
export async function bundleInline(entry: string): Promise<{ code: string; inputs: string[] }> {
  const result = await build({
    entryPoints: [entry],
    bundle: true,
    format: "iife",
    minify: true,
    target: "es2022",
    write: false,
    metafile: true,
    legalComments: "none",
    logLevel: "silent",
  });
  const code = inlineSafe((result.outputFiles[0]?.text ?? "").trim());
  return { code, inputs: Object.keys(result.metafile.inputs).map((input) => path.resolve(input)) };
}

/** Serves `virtual:inline-script/<name>` for each named entry, as its bundled code. */
export function inlineScripts(entries: Readonly<Record<string, string>>): Plugin {
  return {
    name: "frag16:inline-scripts",
    resolveId(id) {
      return id.startsWith(PREFIX) && Object.hasOwn(entries, id.slice(PREFIX.length)) ? `\0${id}` : undefined;
    },
    async load(id) {
      const entry = id.startsWith(`\0${PREFIX}`) ? entries[id.slice(PREFIX.length + 1)] : undefined;
      if (!entry) return undefined;
      const { code, inputs } = await bundleInline(entry);
      for (const input of inputs) this.addWatchFile(input);
      return `export default ${JSON.stringify(code)};`;
    },
  };
}
