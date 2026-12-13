import { describe, expect, it } from "vitest";
import { adminKeyName } from "../../../web/lib/game/adminKey";
import { loadServer, playerName, renameLegacyKeys, socketUrl } from "./server";

const server = { name: "My server", map: "de_dust2", players: 3, slots: 12, amxx: true, port: 27015 };
const answer = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

describe("the play page's start", () => {
  it("joins the server Frag16 Server names, as one server per origin", async () => {
    expect(await loadServer(answer(200, server))).toEqual({
      kind: "ready",
      server: {
        id: "server",
        region: "Frag16 Server",
        name: "My server",
        map: "de_dust2",
        players: 3,
        slots: 12,
        amxx: true,
      },
    });
  });

  it("says why there is nothing to join", async () => {
    expect(await loadServer(answer(503, { error: "The server isn't running." }))).toEqual({
      kind: "offline",
      message: "The server isn't running. Start it on Frag16 Server's page, then try again.",
    });
    expect((await loadServer(answer(200, { name: "No map" }))).kind).toBe("offline");
    expect((await loadServer(answer(404, "Not found"))).kind).toBe("offline");
    const unreachable = await loadServer(async () => {
      throw new TypeError("fetch failed");
    });
    expect(unreachable).toEqual({
      kind: "offline",
      message: "Frag16 Server didn't answer. Check that its container is running.",
    });
  });

  it("finds the bridge beside the page, over TLS when the page is", () => {
    expect(socketUrl("http://10.0.0.5:8080/play/")).toBe("ws://10.0.0.5:8080/play/socket");
    expect(socketUrl("https://cs.example/frag16/play/?map=x#top")).toBe("wss://cs.example/frag16/play/socket");
  });

  it("keeps the player's guest name in the browser", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
    } as Storage;
    const first = playerName(storage, () => 0.5);
    expect(first).toBe("Guest5500");
    expect(playerName(storage, () => 0.1)).toBe(first);
    expect(playerName(null, () => 0)).toBe("Guest1000");
  });

  it("keeps the name and admin secret this browser had while the server was called Outpost", () => {
    const values = new Map<string, string>([
      ["outpost.play.name", "Viper"],
      ["outpost.adminKey.outpost", "A".repeat(22)],
    ]);
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    } as Storage;
    renameLegacyKeys(storage);
    expect(playerName(storage, () => 0.5)).toBe("Viper");
    expect(values.get(adminKeyName("server"))).toBe("A".repeat(22));
    expect([...values.keys()].some((key) => key.startsWith("outpost."))).toBe(false);

    values.set("outpost.play.name", "Older");
    renameLegacyKeys(storage);
    expect(playerName(storage)).toBe("Viper");
    expect(() => renameLegacyKeys(null)).not.toThrow();
  });
});
