import { expect, it, vi } from "vitest";
import { PRINT } from "./chat";
import { takeRotation } from "./rotation";
import { MatchStore } from "./store";

const line = (command: string) => ({ dest: PRINT.console, text: "%s", args: [`[frag16-map] ${command}\n\n`] });

it("shows a last round or a timed warning, and withdraws a cancelled schedule", () => {
  const store = new MatchStore();
  const rotate = vi.fn();
  expect(takeRotation(store, line("last de_nuke"), rotate, 123)).toBe(false);
  expect(store.get().rotation).toEqual({ map: "de_nuke", lastRound: true, at: 123 });
  takeRotation(store, line("clear"), rotate);
  expect(store.get().rotation).toBeNull();
  takeRotation(store, line("soon gg_dust"), rotate, 456);
  expect(store.get().rotation).toEqual({ map: "gg_dust", lastRound: false, at: 456 });
  expect(rotate).not.toHaveBeenCalled();
});

it("only acts on a valid server console instruction, outside the engine message handler", async () => {
  const store = new MatchStore();
  const rotate = vi.fn();
  for (const bad of [
    { ...line("change de_nuke"), dest: PRINT.talk },
    line("change ../test"),
    line("change de_nuke;quit"),
    line("change de_nuke\nquit"),
    line("change " + "a".repeat(32)),
  ])
    expect(takeRotation(store, bad, rotate)).toBe(true);
  expect(takeRotation(store, line("change de_nuke"), rotate)).toBe(false);
  expect(rotate).not.toHaveBeenCalled();
  await Promise.resolve();
  expect(rotate.mock.calls).toEqual([["de_nuke"]]);
});
