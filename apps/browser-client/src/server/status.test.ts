import type { ListedServer } from "@frag16/protocol";
import { describe, expect, it, vi } from "vitest";
import { createStatus, playServer, STATUS_FRESH_MS } from "./status";

const listed: ListedServer = {
  id: "abcdefghjk",
  address: "85.12.34.56:27015",
  country: "LT",
  name: "Listed name",
  map: "de_dust2",
  players: 3,
  bots: 2,
  slots: 16,
  mode: "zombie",
  version: "0.4.0",
  since: 0,
  checkedAt: 0,
};
const address = { host: "85.12.34.56", port: 27015 };
const probe = { ping: 30, name: "Live name", map: "zm_ice", players: 9, slots: 20, bots: 1 };

describe("server.json", () => {
  it("says what the server answers now, and the list's mode and country", () => {
    expect(playServer(listed, probe)).toEqual({
      address: "85.12.34.56:27015",
      name: "Live name",
      map: "zm_ice",
      players: 9,
      slots: 20,
      mode: "zombie",
      country: "LT",
    });
  });

  it("says what the list says when the server doesn't answer", () => {
    expect(playServer(listed, undefined)).toMatchObject({ name: "Listed name", map: "de_dust2", players: 3 });
  });

  it("asks a server once for everyone reading in the same two seconds", async () => {
    let now = 0;
    const ask = vi.fn(async () => probe);
    const status = createStatus({ ask, now: () => now });
    await Promise.all([status.of(address, listed), status.of(address, listed)]);
    now = STATUS_FRESH_MS - 1;
    await status.of(address, listed);
    expect(ask).toHaveBeenCalledTimes(1);
    now = STATUS_FRESH_MS;
    await status.of(address, listed);
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
