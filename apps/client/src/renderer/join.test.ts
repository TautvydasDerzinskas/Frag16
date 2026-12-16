import { describe, expect, it } from "vitest";
import type { ClientApi, Prepared, SyncProgress } from "../shared/api";
import { parseLink } from "../main/link";
import {
  inviteLink,
  JOIN_KEY,
  leaveNote,
  LINK_KEY,
  passLink,
  prepareJoin,
  readTicket,
  takeNote,
  takePassedLink,
} from "./join";

function memory(): Storage & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    key: (i) => [...items.keys()][i] ?? null,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => void items.set(k, String(v)),
    removeItem: (k) => void items.delete(k),
  };
}

const prepared: Prepared = {
  address: "198.51.100.7:27016",
  contentBase: "content/198.51.100.7_27016/",
  probe: { ping: 20, name: "Zombie night", map: "zm_pack", players: 5, slots: 24, bots: 2 },
  files: { kind: "synced" },
};

function api(answer: Prepared) {
  const listeners: ((p: SyncProgress) => void)[] = [];
  const game = {
    prepare: async () => {
      for (const listener of listeners) listener({ done: 1, total: 2, files: 0, of: 1 });
      return answer;
    },
    onPrepare: (callback: (p: SyncProgress) => void) => {
      listeners.push(callback);
      return () => void listeners.splice(listeners.indexOf(callback), 1);
    },
  } as unknown as ClientApi["game"];
  return { api: { game }, listeners };
}

describe("a join, from the launcher to the game page", () => {
  it("gets the server ready, then leaves the game page its ticket", async () => {
    const session = memory();
    const { api: client, listeners } = api(prepared);
    const progress: SyncProgress[] = [];
    const request = {
      address: "play.example.com:27016",
      profile: "p1",
      password: "hunter2",
      listed: { name: "Listed", country: "LT", mode: "zombie" as const },
    };
    expect(await prepareJoin(client, session, request, (p) => progress.push(p))).toBe(prepared);
    expect(progress).toEqual([{ done: 1, total: 2, files: 0, of: 1 }]);
    expect(listeners).toEqual([]);
    expect(readTicket(session)).toEqual({
      address: "198.51.100.7:27016",
      contentBase: "content/198.51.100.7_27016/",
      profile: "p1",
      password: "hunter2",
      listed: true,
      server: { name: "Zombie night", map: "zm_pack", players: 5, slots: 24, region: "LT", mode: "zombie" },
    });
  });

  it("names a server that didn't answer by the list's name, or else its address", async () => {
    const session = memory();
    const quiet = { ...prepared, probe: null };
    await prepareJoin(api(quiet).api, session, {
      address: "a",
      profile: "p1",
      listed: { name: "Listed", country: null, mode: "unknown" },
    });
    expect(readTicket(session)?.server).toEqual({
      name: "Listed",
      map: "",
      players: 0,
      slots: 0,
      region: null,
      mode: "unknown",
    });
    await prepareJoin(api(quiet).api, session, { address: "a", profile: "p1" });
    expect(readTicket(session)?.server.name).toBe("198.51.100.7:27016");
    expect(readTicket(session)?.listed).toBe(false);
  });

  it("reads no ticket that isn't one", () => {
    const session = memory();
    expect(readTicket(session)).toBeUndefined();
    expect(readTicket(null)).toBeUndefined();
    for (const text of ["{", "null", '{"address":"a"}']) {
      session.setItem(JOIN_KEY, text);
      expect(readTicket(session)).toBeUndefined();
    }
    // A content base outside content/ is refused: the page reads only what the main process serves there.
    session.setItem(
      JOIN_KEY,
      JSON.stringify({
        address: "a",
        contentBase: "../../etc/",
        profile: "p",
        server: { name: "", map: "", players: 0, slots: 0, region: null },
      }),
    );
    expect(readTicket(session)).toBeUndefined();
  });

  it("hands why a match ended to the launcher, once", () => {
    const session = memory();
    leaveNote(session, { server: "Zombie night", reason: "Kicked by the server." });
    expect(takeNote(session)).toEqual({ server: "Zombie night", reason: "Kicked by the server." });
    expect(takeNote(session)).toBeUndefined();
    leaveNote(null, { server: "x", reason: "y" });
  });
});

describe("a link handed back from a match", () => {
  it("is taken once, and only as an address", () => {
    const storage = memory();
    passLink(storage, "play.example.com:27015");
    expect(takePassedLink(storage)).toBe("play.example.com:27015");
    expect(takePassedLink(storage)).toBeUndefined();
    storage.setItem(LINK_KEY, "javascript:alert(1)");
    expect(takePassedLink(storage)).toBeUndefined();
    expect(storage.items.has(LINK_KEY)).toBe(false);
  });
});

describe("the Esc menu's invite link", () => {
  it("is frag16.com's web play for a listed server, which anyone can open in a browser", () => {
    expect(inviteLink({ address: "198.51.100.7:27016", listed: true })).toBe(
      "https://frag16.com/play/?server=198.51.100.7:27016",
    );
  });

  it("is a frag16:// link this app opens for a server frag16.com doesn't list, or a ticket from before", () => {
    for (const listed of [false, undefined]) {
      const link = inviteLink({ address: "198.51.100.7:27016", listed });
      expect(link).toBe("frag16://198.51.100.7:27016");
      expect(parseLink(link)).toEqual({ host: "198.51.100.7", port: 27016 });
    }
  });
});
