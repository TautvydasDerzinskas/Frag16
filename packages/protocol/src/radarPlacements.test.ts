import assert from "node:assert/strict";
import { test } from "vitest";
import { RADAR_PLACEMENTS } from "./radarPlacements.ts";

const entries = Object.entries(RADAR_PLACEMENTS);

test("there are generated placements", () => {
  assert.ok(entries.length > 0);
});

test("every map name is lowercase with a prefix and an underscore", () => {
  for (const [name] of entries) {
    assert.match(name, /^[a-z0-9]+_[a-z0-9_]+$/, name);
  }
});

test("every placement has a positive scale and positive whole-number size", () => {
  for (const [name, p] of entries) {
    assert.ok(p.unitsPerPixel > 0, `${name} unitsPerPixel`);
    assert.ok(Number.isInteger(p.width) && p.width > 0, `${name} width`);
    assert.ok(Number.isInteger(p.height) && p.height > 0, `${name} height`);
  }
});

test("every placement has a finite whole-number left and top", () => {
  for (const [name, p] of entries) {
    assert.ok(Number.isFinite(p.left) && Number.isInteger(p.left), `${name} left`);
    assert.ok(Number.isFinite(p.top) && Number.isInteger(p.top), `${name} top`);
  }
});

test("map names are in alphabetical order, as the generator writes them", () => {
  const names = entries.map(([name]) => name);
  assert.deepEqual(names, [...names].sort());
});
