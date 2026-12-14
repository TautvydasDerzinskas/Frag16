import { describe, expect, it } from "vitest";
import { systemOf } from "./system";

const UA = {
  windows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  linux: "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  ubuntu: "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  android:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  chromebook:
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

describe("systemOf", () => {
  it("reads the desktop systems from the user agent", () => {
    expect(systemOf({ userAgent: UA.windows })).toBe("Windows");
    expect(systemOf({ userAgent: UA.mac })).toBe("macOS");
    expect(systemOf({ userAgent: UA.linux })).toBe("Linux");
    expect(systemOf({ userAgent: UA.ubuntu })).toBe("Linux");
  });

  it("gives no answer on phones, tablets and Chromebooks", () => {
    expect(systemOf({ userAgent: UA.android })).toBeUndefined();
    expect(systemOf({ userAgent: UA.iphone })).toBeUndefined();
    expect(systemOf({ userAgent: UA.chromebook })).toBeUndefined();
    // An iPad asks for desktop pages as a Mac; its touch screen gives it away.
    expect(systemOf({ userAgent: UA.mac, touchPoints: 5 })).toBeUndefined();
  });

  it("trusts the browser's own platform first, where it has one", () => {
    expect(systemOf({ userAgent: UA.linux, platform: "Windows" })).toBe("Windows");
    expect(systemOf({ userAgent: UA.windows, platform: "macOS" })).toBe("macOS");
    expect(systemOf({ userAgent: UA.linux, platform: "Linux" })).toBe("Linux");
    expect(systemOf({ userAgent: UA.android, platform: "Android" })).toBeUndefined();
    expect(systemOf({ userAgent: UA.chromebook, platform: "Chrome OS" })).toBeUndefined();
    // A Linux platform with an Android user agent is still a phone.
    expect(systemOf({ userAgent: UA.android, platform: "Linux" })).toBeUndefined();
  });

  it("gives no answer for what it doesn't know", () => {
    expect(systemOf({ userAgent: "" })).toBeUndefined();
    expect(systemOf({ userAgent: "curl/8.7.1" })).toBeUndefined();
  });
});
