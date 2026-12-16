import { describe, expect, it } from "vitest";
import { createLinkLimits, tokenBucket } from "./limits";

describe("link limits", () => {
  it("hold so many links from one address and in all, and free a place when a link goes", () => {
    const limits = createLinkLimits({ total: 3, perAddress: 2 });
    const a1 = limits.take("a");
    expect(limits.take("a")).toBeDefined();
    expect(limits.take("a")).toBeUndefined();
    expect(limits.take("b")).toBeDefined();
    expect(limits.take("c")).toBeUndefined();
    expect(limits.size).toBe(3);
    a1!();
    a1!();
    expect(limits.size).toBe(2);
    expect(limits.take("c")).toBeDefined();
  });
});

describe("a token bucket", () => {
  it("lets a burst through, then its rate, and drops the rest", () => {
    let now = 0;
    const bucket = tokenBucket(10, 3, () => now);
    expect([bucket.take(), bucket.take(), bucket.take(), bucket.take()]).toEqual([true, true, true, false]);
    now = 100;
    expect([bucket.take(), bucket.take()]).toEqual([true, false]);
    now = 10_000;
    expect(bucket.take(4)).toBe(false);
    expect(bucket.take(3)).toBe(true);
  });
});
