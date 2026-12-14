import { describe, expect, it, vi } from "vitest";
import { graphicsCommands, PROFILES } from "../setup/graphics";
import { MatchStore } from "./store";
import { SLOTS } from "./zombie";
import { keepZombieLights, ZOMBIE_LIGHTS } from "./zombieLights";

const slot = (store: MatchStore, index: number, value: number) =>
  store.dispatch({ name: "StatusValue", data: { index, value } }, 0);

describe("dynamic lights on a Zombie Plague server", () => {
  it("turns back on what the Performance profile turns off", () => {
    expect(graphicsCommands(PROFILES.performance)).toContain("r_dynamic 0");
    expect(ZOMBIE_LIGHTS).toBe("r_dynamic 1");
  });

  it("come on once the bridge sends its first slot, and only once", () => {
    const store = new MatchStore();
    const command = vi.fn();
    keepZombieLights(store, command);
    expect(command).not.toHaveBeenCalled();
    slot(store, SLOTS.role, 1);
    expect(command).toHaveBeenCalledExactlyOnceWith(ZOMBIE_LIGHTS);
    slot(store, SLOTS.health, 100);
    slot(store, SLOTS.role, 2);
    expect(command).toHaveBeenCalledOnce();
  });

  it("stay as set on servers without Zombie Plague", () => {
    const store = new MatchStore();
    const command = vi.fn();
    keepZombieLights(store, command);
    slot(store, 1, 5);
    store.dispatch({ name: "Health", data: { health: 100 } }, 0);
    expect(command).not.toHaveBeenCalled();
  });

  it("come on at once when the store already holds Zombie Plague", () => {
    const store = new MatchStore();
    slot(store, SLOTS.role, 1);
    const command = vi.fn();
    keepZombieLights(store, command);
    expect(command).toHaveBeenCalledExactlyOnceWith(ZOMBIE_LIGHTS);
  });

  it("stop being watched when asked", () => {
    const store = new MatchStore();
    const command = vi.fn();
    keepZombieLights(store, command)();
    slot(store, SLOTS.role, 1);
    expect(command).not.toHaveBeenCalled();
  });
});
