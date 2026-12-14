import type { ListedServer } from "@frag16/protocol";
import { describe, expect, it, vi } from "vitest";
import { createListed } from "./listed";

const server = (address: string): ListedServer => ({
  id: "abcdefghjk",
  address,
  country: null,
  name: "A server",
  map: "de_dust2",
  players: 0,
  bots: 0,
  slots: 16,
  mode: "classic",
  version: "0.4.0",
  since: 0,
  checkedAt: 0,
});

function listOf(...addresses: string[]) {
  return vi.fn(async () => Response.json({ servers: addresses.map(server), generatedAt: 1 }));
}

describe("the servers a link may go to", () => {
  it("are those frag16.com lists, at the address it lists", async () => {
    const fetch = listOf("85.12.34.56:27015");
    const listed = createListed({ url: "https://frag16.com/api/servers", fetch });
    expect((await listed.find({ host: "85.12.34.56", port: 27015 }))?.address).toBe("85.12.34.56:27015");
    expect(await listed.find({ host: "85.12.34.56", port: 27016 })).toBeUndefined();
    // The list was fetched once for both.
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("never include this machine or its network, whatever the list says", async () => {
    const fetch = listOf("127.0.0.1:27015", "192.168.1.20:27015");
    const listed = createListed({ url: "https://frag16.com/api/servers", fetch });
    expect(await listed.find({ host: "127.0.0.1", port: 27015 })).toBeUndefined();
    expect(await listed.find({ host: "192.168.1.20", port: 27015 })).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
    // Development lists servers on this machine.
    const dev = createListed({ url: "http://127.0.0.1:9/list", fetch, allowPrivate: true });
    expect(await dev.find({ host: "127.0.0.1", port: 27015 })).toBeDefined();
  });

  it("are none while frag16.com doesn't answer", async () => {
    const listed = createListed({
      url: "https://frag16.com/api/servers",
      fetch: async () => new Response(null, { status: 500 }),
    });
    expect(await listed.find({ host: "85.12.34.56", port: 27015 })).toBeUndefined();
  });
});
