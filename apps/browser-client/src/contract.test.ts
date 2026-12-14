import { describe, expect, it } from "vitest";
import { formatServerAddress, parseServerAddress, serverPath } from "./contract";

describe("a server's address", () => {
  it("is an IPv4 address and a port, as frag16.com's list gives it", () => {
    expect(parseServerAddress("203.0.113.24:27015")).toEqual({ host: "203.0.113.24", port: 27015 });
    expect(serverPath({ host: "203.0.113.24", port: 27015 })).toBe("/servers/203.0.113.24:27015/");
    expect(formatServerAddress({ host: "1.2.3.4", port: 1 })).toBe("1.2.3.4:1");
  });

  it("is nothing else: names, IPv6, a missing or impossible port, more than an address", () => {
    for (const text of [
      "play.example.com:27015",
      "[::1]:27015",
      "203.0.113.24",
      "203.0.113.24:0",
      "203.0.113.24:65536",
      "256.0.0.1:27015",
      "203.0.113.24:27015/x",
      " 203.0.113.24:27015",
    ])
      expect(parseServerAddress(text), text).toBeUndefined();
  });
});
