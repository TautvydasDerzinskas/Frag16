import { describe, expect, it } from "vitest";
import { pageHtml, pagePolicy, serviceOrigin } from "./pageHtml";

describe("the play page's HTML", () => {
  it("names its service, and lets the page reach that service and nothing else outside frag16.com", () => {
    const html = pageHtml('<meta content="%POLICY%"><meta content="%SERVICE%">', "https://play.frag16.com");
    expect(html).toContain('<meta content="https://play.frag16.com">');
    expect(pagePolicy("https://play.frag16.com")).toContain(
      "connect-src 'self' https://play.frag16.com wss://play.frag16.com blob: data:",
    );
    expect(pagePolicy("http://localhost:8080")).toContain("ws://localhost:8080");
    expect(html).not.toContain("%");
  });

  it("takes an origin for the service, nothing more", () => {
    expect(serviceOrigin("https://play.frag16.com/")).toBe("https://play.frag16.com");
    expect(() => serviceOrigin("https://play.frag16.com/servers/")).toThrow("FRAG16_SERVICE");
    expect(() => serviceOrigin("ftp://play.frag16.com")).toThrow("FRAG16_SERVICE");
  });
});
