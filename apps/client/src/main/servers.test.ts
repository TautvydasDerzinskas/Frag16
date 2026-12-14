import { describe, expect, it, vi } from "vitest";
import { createServerList, LIST_FRESH_MS, REFRESH_MIN_MS } from "./servers";

const listed = {
  id: "abcdefghjk",
  address: "203.0.113.24:27015",
  country: "LT",
  name: "Dust2 only",
  map: "de_dust2",
  players: 14,
  bots: 2,
  slots: 20,
  mode: "classic",
  version: "0.1.0",
  since: 1,
  checkedAt: 2,
};

function setup(responses: (() => Response | Promise<Response>)[]) {
  let clock = 1_000_000;
  const fetch = vi.fn(async () => (responses.shift() ?? (() => new Response("", { status: 500 })))());
  const list = createServerList({ fetch, now: () => clock });
  return { list, fetch, tick: (ms: number) => (clock += ms) };
}

const ok = () => new Response(JSON.stringify({ servers: [listed], generatedAt: 5 }));

describe("frag16.com's server list", () => {
  it("is fetched once for everyone asking within 30 seconds", async () => {
    const { list, fetch, tick } = setup([ok, ok]);
    const [a, b] = await Promise.all([list.get(), list.get()]);
    expect(a).toEqual({ servers: [listed], generatedAt: 5 });
    expect(b).toBe(a);
    tick(LIST_FRESH_MS - 1);
    await list.get();
    expect(fetch).toHaveBeenCalledOnce();
    tick(1);
    await list.get();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("lets Refresh fetch again only 10 seconds after the last fetch", async () => {
    const { list, fetch, tick } = setup([ok, ok]);
    expect(list.refreshAt()).toBe(0);
    await list.get();
    expect(list.refreshAt()).toBe(1_000_000 + REFRESH_MIN_MS);
    tick(REFRESH_MIN_MS - 1);
    await list.get(true);
    expect(fetch).toHaveBeenCalledOnce();
    tick(1);
    await list.get(true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps the last list, with why, when a fetch fails", async () => {
    const { list, tick } = setup([
      ok,
      () => new Response("busy", { status: 503 }),
      () => Promise.reject(Error("offline")),
    ]);
    await list.get();
    tick(LIST_FRESH_MS);
    expect(await list.get()).toEqual({ servers: [listed], generatedAt: 5, error: "frag16.com answered 503." });
    tick(LIST_FRESH_MS);
    expect((await list.get()).error).toBe("Couldn't reach frag16.com.");
    expect(list.find("203.0.113.24:27015")?.name).toBe("Dust2 only");
  });

  it("refuses a list that isn't one", async () => {
    const { list } = setup([() => new Response(JSON.stringify({ servers: [{ address: 1 }] }))]);
    expect(await list.get()).toEqual({ servers: [], generatedAt: 0, error: "Couldn't reach frag16.com." });
  });
});
