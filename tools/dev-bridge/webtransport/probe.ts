import playwright from "../../../apps/server/node_modules/playwright-core/index.js";
const { chromium, firefox } = playwright;

const name = process.argv[2] ?? "chrome";
const browser =
  name === "chrome" ? await chromium.launch({ channel: "chrome" }) : await firefox.launch({ headless: false });
console.log(name, browser.version());
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 690 } });
  page.on("pageerror", (error) => console.error(error));
  page.on("console", (msg) => console.log(msg.text().slice(0, 200)));
  page.on("requestfailed", (req) => console.log(req.url(), req.failure()));
  await page.goto("http://127.0.0.1:4175/?" + (process.argv[3] ?? "verify"));
  await page.waitForFunction(() => /PASS|FAIL/.test(document.querySelector("pre")?.textContent ?? ""), undefined, {
    timeout: 190000,
  });
  const result = await page.locator("pre").textContent();
  if (!result?.includes("PASS")) process.exitCode = 1;
} finally {
  await browser.close();
}
