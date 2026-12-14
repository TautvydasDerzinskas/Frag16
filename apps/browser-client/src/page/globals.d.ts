// What the page's build (scripts/page.ts) gives the page's script. Stylesheets it imports compile with Dart Sass: CSS
// Modules give their class names.
declare module "*.module.scss" {
  const classes: Readonly<Record<string, string>>;
  export default classes;
}
declare module "*.scss";

/** The engine's modules and the packs beside them, as the page's own build serves them from build/. */
declare const FRAG16_BUILDS: Pick<import("../../../web/lib/game/content/plan").Builds, "engine" | "files">;
