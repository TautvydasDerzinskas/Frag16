import { describe, expect, it, vi } from "vitest";
import { graphicsCommands, PROFILES } from "../setup/graphics";
import { MatchStore } from "./store";
import { SLOTS } from "./zombie";
import { keepModeSettings, MODE_SETTINGS } from "./modeSettings";

const slot = (store: MatchStore, index: number, value: number) =>
  store.dispatch({ name: "StatusValue", data: { index, value } }, 0);
/** War3FT's status line for a fresh Night Elf, as it shows at level 0 with no items. */
const war3 = (store: MatchStore) =>
  store.dispatch({ name: "StatusText", data: { line: 0, text: "Night Elves of Kalimdor  XP: 0/150 " } }, 0);

describe("what a game mode needs from the player's settings", () => {
  it("turns back on Zombie Plague's lights and every player's own model, which the Performance profile turns off", () => {
    const performance = graphicsCommands(PROFILES.performance);
    expect(performance).toContain("r_dynamic 0");
    expect(performance).toContain("cl_minmodels 1");
    expect(MODE_SETTINGS.zombie.commands).toEqual(["r_dynamic 1", "cl_minmodels 0"]);
    expect(MODE_SETTINGS.war3.commands).toEqual(["cl_minmodels 0"]);
  });

  it("runs Zombie Plague's once the bridge sends its first slot, and only once", () => {
    const store = new MatchStore();
    const command = vi.fn();
    keepModeSettings(store, command);
    expect(command).not.toHaveBeenCalled();
    slot(store, SLOTS.role, 1);
    expect(command.mock.calls).toEqual([["r_dynamic 1"], ["cl_minmodels 0"]]);
    slot(store, SLOTS.health, 100);
    slot(store, SLOTS.role, 2);
    expect(command).toHaveBeenCalledTimes(2);
  });

  it("runs War3FT's once its status line arrives", () => {
    const store = new MatchStore();
    const command = vi.fn();
    keepModeSettings(store, command);
    war3(store);
    expect(command.mock.calls).toEqual([["cl_minmodels 0"]]);
    war3(store);
    expect(command).toHaveBeenCalledOnce();
  });

  it("leaves the settings as set on servers without either mode", () => {
    const store = new MatchStore();
    const command = vi.fn();
    keepModeSettings(store, command);
    slot(store, 1, 5);
    store.dispatch({ name: "Health", data: { health: 100 } }, 0);
    expect(command).not.toHaveBeenCalled();
  });

  it("runs at once for a mode the store already shows", () => {
    const store = new MatchStore();
    slot(store, SLOTS.role, 1);
    const command = vi.fn();
    keepModeSettings(store, command);
    expect(command.mock.calls).toEqual([["r_dynamic 1"], ["cl_minmodels 0"]]);
  });

  it("stops watching when asked", () => {
    const store = new MatchStore();
    const command = vi.fn();
    keepModeSettings(store, command)();
    slot(store, SLOTS.role, 1);
    war3(store);
    expect(command).not.toHaveBeenCalled();
  });
});
