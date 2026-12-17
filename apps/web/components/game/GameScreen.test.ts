import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { memoryStorage, openProfileBook } from "../../lib/game/setup/profileBook";
import { newProfile } from "../../lib/game/setup/profiles";
import { addProfile } from "../../lib/game/setup/profileStore";
import { GameScreen, type GameServerInfo } from "./GameScreen";

function screen(mode: GameServerInfo["mode"], setup = true) {
  const local = memoryStorage();
  addProfile(local, newProfile("player", "Player", [], 1));
  const book = openProfileBook({ local, session: memoryStorage(), server: "test" });
  return renderToStaticMarkup(
    createElement(GameScreen, {
      server: { id: "test", name: "Test", map: "de_dust2", players: 2, slots: 16, region: null, amxx: true, mode },
      name: "Player",
      contentBase: "content/",
      bridge: { kind: "host", url: "https://example.test/connect" },
      exit: { href: "/", label: "Back" },
      pictures: "/maps",
      setup: setup ? { book } : undefined,
    }),
  );
}

it.each([
  ["csdm", "dead-heat.webp", "Deathmatch"],
  ["gungame", "switchback.webp", "Race to the knife"],
  ["war3", "winter-squad.webp", "war3-scoreboard.webp"],
  ["zombie", "outbreak-squad.webp", "quarantine.webp"],
] as const)("shows the %s scene and title behind setup before joining", (mode, image, title) => {
  const html = screen(mode);
  expect(html).toContain("Before you play");
  const backdrop = html.split("<dialog")[0]!;
  expect(backdrop).toContain(`data-mode="${mode}"`);
  expect(backdrop).toContain(`/maps/${image}`);
  expect(backdrop).toContain(title);
  expect(backdrop).not.toContain('role="status"');
  expect(backdrop).not.toContain("Joining server");
  expect(backdrop).not.toContain("Cancel");
});

it("keeps the map behind setup for classic servers", () => {
  const backdrop = screen("classic").split("<dialog")[0]!;
  expect(backdrop).toContain("/maps/de_dust2.backdrop.jpg");
  expect(backdrop).toContain("<b>de_dust2</b>");
});

it("shows join progress and Cancel with the mode artwork when joining", () => {
  const html = screen("csdm", false);
  expect(html).toContain("/maps/dead-heat.webp");
  expect(html).toContain('role="status"');
  expect(html).toContain("Joining server");
  expect(html).toContain("Cancel");
});
