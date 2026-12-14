import { describe, expect, it } from "vitest";
import { clientAddress, publicIPv4 } from "./address";

describe("where a link may go", () => {
  it("is a public IPv4 address", () => {
    expect(publicIPv4("8.8.8.8")).toBe(true);
    expect(publicIPv4("85.12.34.56")).toBe(true);
  });

  it("is never this machine, a private network or a reserved address", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.20",
      "100.64.0.1",
      "169.254.169.254",
      "0.0.0.0",
      "192.0.2.10",
      "198.18.0.1",
      "198.51.100.7",
      "203.0.113.24",
      "224.0.0.1",
      "255.255.255.255",
      "::1",
      "localhost",
    ])
      expect(publicIPv4(ip), ip).toBe(false);
  });
});

describe("where a player comes from", () => {
  const request = (headers: Record<string, string | string[]>, remoteAddress = "172.17.0.1") =>
    ({ headers, socket: { remoteAddress } }) as never;

  it("is the connection's address without a proxy to name it", () => {
    expect(clientAddress(request({ "x-real-ip": "9.9.9.9" }), undefined)).toBe("172.17.0.1");
  });

  it("is what the proxy in front names, the last it added to a list", () => {
    expect(clientAddress(request({ "cf-connecting-ip": "9.9.9.9" }), "cf-connecting-ip")).toBe("9.9.9.9");
    expect(clientAddress(request({ "x-forwarded-for": "6.6.6.6, 9.9.9.9" }), "x-forwarded-for")).toBe("9.9.9.9");
    expect(clientAddress(request({}), "x-real-ip")).toBe("172.17.0.1");
  });
});
