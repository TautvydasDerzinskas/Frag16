import { describe, expect, it } from "vitest";
import { GET, getStaticPaths } from "../pages/flags/[country].svg";
import { hostingCountry } from "./country";

describe("server locations", () => {
  it("uses the full English country name and a local flag", () => {
    expect(hostingCountry("PL")).toEqual({ name: "Poland", src: "/flags/pl.svg" });
    expect(hostingCountry("lt")).toEqual({ name: "Lithuania", src: "/flags/lt.svg" });
    expect(hostingCountry("XK")).toEqual({ name: "Kosovo", src: "/flags/xk.svg" });
    expect(hostingCountry("US")?.name).toBe("the United States");
  });

  it.each([null, "", "XX", "T1", "ZZ", "QZ", "..", "/pl", "PL?"])("uses the globe for %s", (code) => {
    expect(hostingCountry(code)).toBeNull();
  });

  it("can name and serve every ISO country and territory plus Kosovo", async () => {
    const paths = getStaticPaths();
    expect(new Set(paths.map(({ params }) => params.country)).size).toBe(250);
    for (const path of paths) {
      const code = path.params.country;
      const location = hostingCountry(code);
      expect(location?.name, code).toBeTruthy();
      expect(location?.src).toBe(`/flags/${code}.svg`);
      const response = await GET(path);
      expect(response.headers.get("content-type")).toBe("image/svg+xml");
      const svg = await response.text();
      expect(svg).toContain("<svg");
      expect(svg).toContain("The MIT License");
    }
  });
});
