// The play page's script (src/page/main.tsx), as esbuild bundles it: the web app's game screen without Next.js.
import { dirname, join, resolve } from "node:path";
import type { BuildOptions, Plugin } from "esbuild";
import * as sass from "sass";

const app = resolve(import.meta.dirname, "..");
const repo = resolve(app, "../..");

/** SCSS through Dart Sass, as Next.js compiles the web app's: CSS Modules (*.module.scss) as esbuild's local CSS. */
export const scss: Plugin = {
  name: "scss",
  setup(context) {
    context.onLoad({ filter: /\.scss$/ }, ({ path }) => ({
      contents: sass.compile(path, { loadPaths: [join(repo, "node_modules")], style: "compressed" }).css,
      loader: path.endsWith(".module.scss") ? "local-css" : "css",
      resolveDir: dirname(path),
    }));
  },
};

/** next/link without Next.js: a plain link (src/page/link.tsx). */
export const plainLinks: Plugin = {
  name: "plain-links",
  setup(context) {
    context.onResolve({ filter: /^next\/link$/ }, () => ({ path: join(app, "src", "page", "link.tsx") }));
  },
};

/** esbuild's options for the page's script, written to outfile (play.js) with its CSS beside it. */
export function pageBundle(outfile: string): BuildOptions {
  return {
    entryPoints: [join(app, "src", "page", "main.tsx")],
    outfile,
    bundle: true,
    format: "esm",
    platform: "browser",
    loader: { ".svg": "file", ".webp": "file" },
    target: ["chrome120", "firefox120", "safari17"],
    minify: true,
    sourcemap: true,
    legalComments: "linked",
    // React's automatic runtime, as tsconfig.json says. esbuild applies tsconfig.json only to the files it resolves
    // itself, so without this the file a plugin swaps in (link.tsx) calls a global React the page doesn't have.
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [scss, plainLinks],
    logLevel: "warning",
  };
}
