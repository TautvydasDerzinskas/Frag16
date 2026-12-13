import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bundleInline, inlineSafe } from "./inline-scripts";

const FESTIVE = fileURLToPath(new URL("../scripts/festive.ts", import.meta.url));
const read = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");

describe("inlineSafe", () => {
  it("leaves nothing that would end the script tag or open a comment", () => {
    const code = inlineSafe('a="</script>";b="</SCRIPT >";c="<!-- x";d="<b>"');
    expect(code).not.toMatch(/<\/script/i);
    expect(code).not.toContain("<!--");
    expect(code).toBe('a="<\\/script>";b="<\\/SCRIPT >";c="<\\x21-- x";d="<b>"');
  });

  it("reads the same to JavaScript, in strings, templates and patterns", () => {
    const text = 'return ["</script>", `<!--`, /<\\/script>|<!--/u.test("<!--"), /<!--/.test("x<!--")]';
    expect(new Function(inlineSafe(text))()).toEqual(new Function(text)());
  });
});

describe("the festive script", () => {
  it("bundles to one classic script, with the theme's dressing in it", async () => {
    const { code, inputs } = await bundleInline(FESTIVE);
    expect(code).toMatch(/^(?:"use strict";)?\(\(\)=>\{/);
    expect(code).not.toMatch(/\bimport\s*[({"']|\bexport\b|\brequire\(/);
    expect(code).toContain("brand-mark");
    expect(code).toContain("festive-card");
    expect(code).toBe(inlineSafe(code));
    expect(inputs.some((input) => input.endsWith("packages/theme/src/festive/dress.ts"))).toBe(true);
  });

  it("runs straight after the mark it dresses, in the header", () => {
    const layout = read("../layouts/Site.astro");
    const host = layout.indexOf('<span class="festive-host" id="brand-mark"><Logo size={30} /></span>');
    const script = layout.indexOf("<script is:inline set:html={festiveScript}></script>");
    expect(host).toBeGreaterThan(0);
    expect(script).toBeGreaterThan(host);
    expect(script).toBeLessThan(layout.indexOf("</header>"));
    expect(layout).toContain('import festiveScript from "virtual:inline-script/festive";');
    expect(read("../../astro.config.ts")).toContain(
      'inlineScripts({ festive: fileURLToPath(new URL("./src/scripts/festive.ts"',
    );
  });

  it("is styled by the theme's festive layer", () => {
    expect(read("../styles/global.scss")).toContain('meta.load-css("@frag16/theme/scss/festive")');
  });
});
