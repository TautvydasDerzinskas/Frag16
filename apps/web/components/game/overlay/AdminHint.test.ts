import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { type Moment, PREVIEW_ME, previewState } from "../../../lib/game/match/preview";
import { MatchStore } from "../../../lib/game/match/store";
import { Hud } from "./Hud";
import css from "./AdminHint.module.scss";

afterEach(() => {
  vi.useRealTimers();
});

const storeAt = (moment: Moment) => {
  const store = new MatchStore();
  store.update(() => previewState(moment, Date.now()));
  return store;
};
const draw = (store: MatchStore, adminOpen = false) =>
  renderToStaticMarkup(
    createElement(Hud, {
      store,
      me: PREVIEW_ME,
      players: undefined,
      command: () => {},
      onAdmin: () => {},
      adminOpen,
    }),
  );
const hints = (html: string) => html.split(`class="${css.hint}"`).length - 1;

it("shows a watching admin one button that names both keys and what the menu is for", () => {
  for (const moment of ["adminDead", "adminSpectate", "adminWar3"] as const) {
    const html = draw(storeAt(moment));
    expect(hints(html), moment).toBe(1);
    // The button's own text is its accessible name.
    const button = html.match(new RegExp(`<button[^>]*class="${css.hint}".*?</button>`))![0];
    expect(button).not.toContain("aria-label");
    expect(button.replace(/<[^>]+>/g, "").replace(/\s+/g, " ")).toBe("~ or F2 Admin menu Players, maps and votes");
    // The old key in the spectator bar is gone, so F2 is named once.
    expect(html.split("<kbd>F2</kbd>")).toHaveLength(2);
  }
});

it("isn't there for ordinary players, the living, or while the command bar is open", () => {
  expect(hints(draw(storeAt("dead")))).toBe(0);
  expect(hints(draw(storeAt("classic")))).toBe(0);
  expect(hints(draw(storeAt("adminDead"), true))).toBe(0);
});

it("stays for as long as the admin watches", () => {
  vi.useFakeTimers();
  const store = storeAt("adminSpectate");
  vi.advanceTimersByTime(10 * 60_000);
  expect(hints(draw(store))).toBe(1);
});
