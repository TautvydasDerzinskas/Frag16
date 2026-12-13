import { describe, expect, it } from "vitest";
import { fuseBurn, fuseUrgent, URGENT_FUSE_MS } from "./fuse";

describe("the bomb's fuse on the HUD", () => {
  // Planted at 60 s, explodes at 105 s: a 45 second fuse (mp_c4timer 45).
  const plantedAt = 60_000;
  const endsAt = 105_000;

  it("starts the line at the share of the fuse left, burning to nothing as it ends", () => {
    // The fuse arrives a second after the plant.
    expect(fuseBurn(plantedAt, endsAt, 61_000)).toEqual({ from: 44 / 45, burnMs: 44_000, urgentInMs: 34_000 });
    // Drawn again mid-way, as when the screen opens after the plant.
    expect(fuseBurn(plantedAt, endsAt, 82_500)).toEqual({ from: 0.5, burnMs: 22_500, urgentInMs: 12_500 });
  });

  it("turns red at once in the last ten seconds, and leaves nothing once it has blown", () => {
    expect(fuseBurn(plantedAt, endsAt, endsAt - 4_000)).toMatchObject({ burnMs: 4_000, urgentInMs: 0 });
    expect(fuseBurn(plantedAt, endsAt, endsAt + 2_000)).toEqual({ from: 0, burnMs: 0, urgentInMs: 0 });
  });

  it("never draws more than the whole line, nor divides by a fuse of no length", () => {
    expect(fuseBurn(plantedAt, endsAt, plantedAt - 500).from).toBe(1);
    expect(fuseBurn(endsAt, endsAt, endsAt - 1_000)).toEqual({ from: 0, burnMs: 1_000, urgentInMs: 0 });
  });

  it("beats the clock only in the fuse's last ten seconds", () => {
    expect(fuseUrgent(URGENT_FUSE_MS + 1)).toBe(false);
    expect(fuseUrgent(URGENT_FUSE_MS)).toBe(true);
    expect(fuseUrgent(1)).toBe(true);
    expect(fuseUrgent(0)).toBe(false);
  });
});
