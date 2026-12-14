import { afterEach, describe, expect, it } from "vitest";
import { catchPointerLockRefusals, freeMouse } from "./pointerLock";

describe("pointer lock", () => {
  const unhandled: unknown[] = [];
  const record = (reason: unknown) => unhandled.push(reason);
  afterEach(() => {
    process.off("unhandledRejection", record);
    unhandled.length = 0;
  });

  it("swallows the browser's refusal instead of leaving it unhandled", async () => {
    process.on("unhandledRejection", record);
    const asked: unknown[] = [];
    const canvas = {
      requestPointerLock: (options?: PointerLockOptions) => {
        asked.push(options);
        return Promise.reject(new Error("WrongDocumentError: not valid for pointer lock"));
      },
    };
    catchPointerLockRefusals(canvas);
    void canvas.requestPointerLock({ unadjustedMovement: true });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(asked).toEqual([{ unadjustedMovement: true }]);
    expect(unhandled).toEqual([]);
  });

  it("passes a granted lock through, and copes with browsers that answer nothing", async () => {
    const granted = { requestPointerLock: () => Promise.resolve() };
    catchPointerLockRefusals(granted);
    await expect(granted.requestPointerLock()).resolves.toBeUndefined();
    const old = { requestPointerLock: () => undefined as unknown as Promise<void> };
    catchPointerLockRefusals(old);
    expect(old.requestPointerLock()).toBeUndefined();
    const none: { requestPointerLock?: () => Promise<void> } = {};
    catchPointerLockRefusals(none);
    expect(none.requestPointerLock).toBeUndefined();
  });

  it("frees the mouse only while the game has it", () => {
    let exits = 0;
    const exitPointerLock = () => {
      exits += 1;
    };
    freeMouse({ pointerLockElement: {} as Element, exitPointerLock });
    expect(exits).toBe(1);
    freeMouse({ pointerLockElement: null, exitPointerLock });
    expect(exits).toBe(1);
  });
});
