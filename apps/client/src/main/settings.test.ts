import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadSettings, saveSettings } from "./settings";

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});
const file = () => {
  const folder = mkdtempSync(join(tmpdir(), "frag16-settings-"));
  folders.push(folder);
  return join(folder, "nested", "client.json");
};

describe("the client's settings", () => {
  it("are kept and read back", () => {
    const at = file();
    expect(loadSettings(at)).toEqual({});
    saveSettings(at, { gameFolder: "/games/Half-Life" });
    expect(loadSettings(at)).toEqual({ gameFolder: "/games/Half-Life" });
    expect(readFileSync(at, "utf8")).toBe('{\n  "gameFolder": "/games/Half-Life"\n}\n');
  });

  it("are none when the file isn't the client's", () => {
    const at = file();
    saveSettings(at, {});
    for (const text of ["not json", "null", "[]", '{"gameFolder": 3}', '{"gameFolder": "relative/path"}']) {
      writeFileSync(at, text);
      expect(loadSettings(at)).toEqual({});
    }
  });
});
