import { describe, expect, it } from "vitest";
import { readConfig } from "./config";

describe("the service's settings", () => {
  it("default to frag16.com, with the volume's folders", () => {
    const config = readConfig({}, "/opt/play");
    expect(config).toMatchObject({
      port: 8080,
      origins: ["https://frag16.com"],
      site: "https://frag16.com",
      listUrl: "https://frag16.com/api/servers",
      game: "/data/game",
      servers: "/data/servers",
      mapPack: undefined,
      build: "/opt/play",
      maxLinks: 256,
      maxLinksPerAddress: 8,
      clientIpHeader: undefined,
      allowPrivate: false,
    });
  });

  it("read what a host sets, and take an empty setting as unset", () => {
    const config = readConfig(
      {
        FRAG16_PORT: "9000",
        FRAG16_ORIGINS: "https://frag16.com, http://localhost:4321",
        FRAG16_SITE: "https://frag16.com/",
        FRAG16_MAP_PACK: "/opt/map-pack",
        FRAG16_CLIENT_IP_HEADER: "CF-Connecting-IP",
        FRAG16_GAME: "",
        FRAG16_ALLOW_PRIVATE: "1",
      },
      "/opt/play",
    );
    expect(config.port).toBe(9000);
    expect(config.origins).toEqual(["https://frag16.com", "http://localhost:4321"]);
    expect(config.site).toBe("https://frag16.com");
    expect(config.mapPack).toBe("/opt/map-pack/cstrike");
    expect(config.clientIpHeader).toBe("cf-connecting-ip");
    expect(config.game).toBe("/data/game");
    expect(config.allowPrivate).toBe(true);
  });

  it("say every setting that's wrong", () => {
    expect(() =>
      readConfig({ FRAG16_PORT: "http", FRAG16_ORIGINS: "https://frag16.com/play/", FRAG16_MAX_LINKS: "0" }, "/"),
    ).toThrow(/FRAG16_PORT[\s\S]*FRAG16_ORIGINS[\s\S]*FRAG16_MAX_LINKS/);
  });
});
