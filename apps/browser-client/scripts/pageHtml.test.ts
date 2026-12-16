import { expect, it } from "vitest";
import { pageHtml } from "./pageHtml";

it("keeps executable code on the site and permits direct connections on the game port", () => {
  const page = pageHtml('<meta content="%POLICY%">');
  expect(page).toContain("connect-src 'self' https:");
  expect(page).toContain("script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' blob:;");
  expect(page).not.toContain("%");
});
