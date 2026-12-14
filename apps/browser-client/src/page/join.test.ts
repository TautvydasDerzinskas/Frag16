import { describe, expect, it, vi } from "vitest";
import { countPlayers, inviteLink, joinPlace, loadServer } from "./join";

const place = joinPlace("?server=85.12.34.56:27015", "https://play.frag16.com")!;

describe("where the play page joins", () => {
  it("is the server its address names, on the service the page was built for", () => {
    expect(place).toEqual({
      address: "85.12.34.56:27015",
      base: "https://play.frag16.com/servers/85.12.34.56:27015/",
      socket: "wss://play.frag16.com/servers/85.12.34.56:27015/socket",
    });
    expect(joinPlace("?server=127.0.0.1:27115", "http://localhost:8080")?.socket).toBe(
      "ws://localhost:8080/servers/127.0.0.1:27115/socket",
    );
  });

  it("is nowhere without a server's address", () => {
    expect(joinPlace("", "https://play.frag16.com")).toBeUndefined();
    expect(joinPlace("?server=evil.example:27015", "https://play.frag16.com")).toBeUndefined();
    expect(joinPlace("?server=85.12.34.56:27015/../../x", "https://play.frag16.com")).toBeUndefined();
  });
});

describe("the server the play page joins", () => {
  const server = {
    address: "85.12.34.56:27015",
    name: "Zombies",
    map: "zm_ice",
    players: 4,
    slots: 20,
    mode: "zombie",
    country: "LT",
  };

  it("comes from the service, kept by its address", async () => {
    const get = vi.fn(async () => Response.json(server));
    expect(await loadServer(get, place)).toEqual({
      kind: "ready",
      server: {
        id: "85.12.34.56:27015",
        name: "Zombies",
        map: "zm_ice",
        players: 4,
        slots: 20,
        region: "LT",
        amxx: false,
      },
    });
    expect(get).toHaveBeenCalledWith("https://play.frag16.com/servers/85.12.34.56:27015/server.json", {
      cache: "no-store",
    });
    expect(await countPlayers(get, place, new AbortController().signal)).toEqual({
      players: 4,
      slots: 20,
      map: "zm_ice",
    });
  });

  it("is none, with the service's reason, when there's nothing to join", async () => {
    const unlisted = async () =>
      Response.json({ error: "frag16.com doesn't list this server right now." }, { status: 404 });
    expect(await loadServer(unlisted, place)).toEqual({
      kind: "offline",
      message: "frag16.com doesn't list this server right now.",
    });
    const down = async () => {
      throw new TypeError("Failed to fetch");
    };
    expect((await loadServer(down, place)).kind).toBe("offline");
    expect(await countPlayers(down, place, new AbortController().signal)).toBeNull();
    const garbled = async () => new Response("<html>", { status: 502 });
    expect(await loadServer(garbled, place)).toEqual({
      kind: "offline",
      message: "Web play couldn't load the server (502).",
    });
  });
});

describe("inviteLink", () => {
  it("is this page for the same server, which the page reads back as it opens", () => {
    const link = inviteLink("https://frag16.com/play/", "85.12.34.56:27015");
    expect(link).toBe("https://frag16.com/play/?server=85.12.34.56:27015");
    const url = new URL(link);
    expect(joinPlace(url.search, "https://play.frag16.com")?.address).toBe("85.12.34.56:27015");
  });
});
