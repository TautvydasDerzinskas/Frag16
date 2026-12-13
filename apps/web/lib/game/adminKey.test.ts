import { describe, expect, it } from "vitest";
import { ADMIN_KEY_LENGTH, adminKey, adminKeyName } from "./adminKey";

/** A Storage stand-in over a Map. */
function memory(entries: Record<string, string> = {}) {
  const map = new Map(Object.entries(entries));
  return { map, getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
}
const bytes = (start: number) => (n: number) => Uint8Array.from({ length: n }, (_, i) => start + i);

describe("admin key", () => {
  it("makes a secret of plain letters the first time, and keeps it for the server", () => {
    const storage = memory();
    const secret = adminKey(storage, "srv_1", bytes(0));
    expect(secret).toHaveLength(ADMIN_KEY_LENGTH);
    expect(secret).toBe("ABCDEFGHIJKLMNOPQRSTUV");
    expect(storage.map.get(adminKeyName("srv_1"))).toBe(secret);
    // Every byte picks a letter evenly, the high bits aside, and none can end a console command.
    expect(adminKey(memory(), "srv_1", bytes(50))).toBe("yz0123456789-_ABCDEFGH");
    expect(adminKey(storage, "srv_1", bytes(100))).toBe(secret);
  });

  it("gives each server its own, so no server learns another's", () => {
    const storage = memory();
    expect(adminKey(storage, "srv_1", bytes(0))).not.toBe(adminKey(storage, "srv_2", bytes(7)));
    expect(storage.map.size).toBe(2);
  });

  it("replaces a kept value that isn't a secret it made", () => {
    const storage = memory({ [adminKeyName("srv_1")]: 'short";quit' });
    expect(adminKey(storage, "srv_1", bytes(0))).toBe("ABCDEFGHIJKLMNOPQRSTUV");
  });

  it("still joins with a secret where storage is refused, for this visit", () => {
    const refusing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(adminKey(refusing, "srv_1", bytes(0))).toBe("ABCDEFGHIJKLMNOPQRSTUV");
    expect(adminKey(null, "srv_1", bytes(0))).toHaveLength(ADMIN_KEY_LENGTH);
  });
});
