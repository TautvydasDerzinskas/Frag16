import { describe, expect, it } from "vitest";
import { botCheck, countryReader, readPlayerInfo, saysBot, VALUE_FOR_KEY_AT } from "./players";
import { type EngineRuntime, readCString } from "./runtime";
import { asWasmHandler } from "./userMessages";

const ENGFUNCS = 256;
const FUNC_SLOT = 3;

/**
 * A made-up engine: the client's copy of the engine's functions (gEngfuncs) at ENGFUNCS, with PlayerInfo_ValueForKey
 * in the function table answering each player's user info as `userinfo` has it (missing: no such player).
 */
function fakeEngine(userinfo: Record<number, Record<string, string>>, handedOver = true) {
  const memory = new WebAssembly.Memory({ initial: 1 });
  const table = new WebAssembly.Table({ initial: 8, element: "anyfunc" });
  const bytes = () => new Uint8Array(memory.buffer);
  let next = 4096;
  const malloc = (size: number) => {
    const at = next;
    next += size + 8;
    return at;
  };
  const string = (text: string) => {
    const at = malloc(text.length + 1);
    bytes().set(new TextEncoder().encode(`${text}\0`), at);
    return at;
  };
  const asked: string[] = [];
  const valueForKey = (player: number, key: number) => {
    const name = readCString(bytes(), key);
    asked.push(name);
    const info = userinfo[player];
    return info ? string(info[name] ?? "") : 0;
  };
  table.set(FUNC_SLOT, asWasmHandler(valueForKey));
  if (handedOver) new DataView(memory.buffer).setUint32(ENGFUNCS + VALUE_FOR_KEY_AT, FUNC_SLOT, true);
  const rt: EngineRuntime = {
    memory,
    table,
    exports: {
      malloc,
      free: () => {},
      dlsym: (_handle, name) => (readCString(bytes(), name) === "gEngfuncs" ? ENGFUNCS : 0),
    },
    staticData: { from: 0, to: 4096 },
  };
  return { rt, asked };
}

it("reads only known flag codes from public userinfo", () => {
  const { rt, asked } = fakeEngine({ 1: { f16cc: "LT" }, 2: { f16cc: "XX" }, 3: { f16cc: "LTxyz" } });
  expect([1, 2, 3, 4].map(countryReader(rt))).toEqual(["LT", undefined, undefined, undefined]);
  expect(new Set(asked)).toEqual(new Set(["f16cc"]));
});

describe("which players are bots", () => {
  it("asks the engine for each player's *bot key, as the game's own scoreboard does", () => {
    const { rt, asked } = fakeEngine({ 1: { "*bot": "1", name: "Bot" }, 2: { name: "Person" }, 3: { "*bot": "0" } });
    const isBot = botCheck(rt)!;
    expect([1, 2, 3, 4].map(isBot)).toEqual([true, false, false, false]);
    expect(new Set(asked)).toEqual(new Set(["*bot"]));
  });

  it("says no one is a bot until the engine has handed the client its functions", () => {
    expect(botCheck(fakeEngine({ 1: { "*bot": "1" } }, false).rt)!(1)).toBe(false);
  });

  it("has nothing to ask without the client's copy of the engine's functions", () => {
    const { rt } = fakeEngine({});
    rt.exports.dlsym = () => 0;
    expect(botCheck(rt)).toBeUndefined();
  });

  it("reads a *bot value as the client does", () => {
    expect(["1", "2", "1x", "0", "", "-1", "yes"].map(saysBot)).toEqual([true, true, true, false, false, false, false]);
  });

  it("marks the bots in the player list", () => {
    const bytes = new Uint8Array(2048);
    const view = new DataView(bytes.buffer);
    const list = 64;
    for (const [index, name] of [
      [1, "Bot"],
      [2, "Person"],
    ] as const) {
      bytes.set(new TextEncoder().encode(name), 1500 + index * 16);
      view.setUint32(list + index * 32, 1500 + index * 16, true);
    }
    expect(readPlayerInfo(bytes, list, (index) => index === 1).map((p) => [p.name, p.bot])).toEqual([
      ["Bot", true],
      ["Person", false],
    ]);
    expect(readPlayerInfo(bytes, list).map((p) => p.bot)).toEqual([false, false]);
  });
});
