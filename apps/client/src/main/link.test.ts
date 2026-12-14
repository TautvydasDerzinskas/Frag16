import { describe, expect, it } from "vitest";
import { formatAddress, linkInArgs, linkTo, parseAddress, parseLink, resolveAddress, validHost } from "./link";
import { clientLink } from "../../../site/src/lib/site";

describe("frag16:// links", () => {
  it("name a server by IPv4 address and port", () => {
    expect(parseLink("frag16://203.0.113.24:27015")).toEqual({ host: "203.0.113.24", port: 27015 });
    expect(parseLink("frag16://203.0.113.24:27016/")).toEqual({ host: "203.0.113.24", port: 27016 });
    expect(parseLink("FRAG16://203.0.113.24:27015")).toEqual({ host: "203.0.113.24", port: 27015 });
    expect(parseLink("  frag16://203.0.113.24:27015\n")).toEqual({ host: "203.0.113.24", port: 27015 });
  });

  it("take the game port 27015 when none is given", () => {
    expect(parseLink("frag16://203.0.113.24")).toEqual({ host: "203.0.113.24", port: 27015 });
  });

  it("may name a server by host name, this computer's too, for a server running on it", () => {
    expect(parseLink("frag16://Play.Example.com:27020")).toEqual({ host: "play.example.com", port: 27020 });
    expect(parseLink("frag16://localhost:27115")).toEqual({ host: "localhost", port: 27115 });
  });

  it("refuse anything more than an address, so nothing reaches the engine as text", () => {
    for (const link of [
      "frag16://203.0.113.24:27015;quit",
      "frag16://203.0.113.24:27015/connect",
      "frag16://203.0.113.24:27015?map=de_dust2",
      "frag16://203.0.113.24:27015#x",
      "frag16://user@203.0.113.24:27015",
      'frag16://203.0.113.24:27015"',
      "frag16://203.0.113.24 27015",
      "frag16://203.0.113.24:0",
      "frag16://203.0.113.24:65536",
      "frag16://203.0.113.24:",
      "frag16://256.0.0.1:27015",
      "frag16://[::1]:27015",
      "frag16://-bad-.com",
      "frag16://exa_mple.com",
      "frag16://12345",
      "frag16://",
      "frag16:203.0.113.24",
      "http://203.0.113.24:27015",
      "frag16://" + "a".repeat(300) + ".com",
    ]) {
      expect(parseLink(link), link).toBeUndefined();
    }
  });

  it("are found among a process's arguments", () => {
    expect(linkInArgs(["/Applications/Frag16", "--flag", "frag16://203.0.113.24:27015/"])).toEqual({
      host: "203.0.113.24",
      port: 27015,
    });
    expect(linkInArgs(["Frag16.exe", "frag16://bad link", "--x"])).toBeUndefined();
  });

  it("go round from an address", () => {
    expect(parseLink(linkTo({ host: "198.51.100.7", port: 27015 }))).toEqual({ host: "198.51.100.7", port: 27015 });
  });

  it("know a host name from a word", () => {
    expect(validHost("frag16.com")).toBe(true);
    expect(validHost("a.b.c.example")).toBe(true);
    expect(validHost("10.0.0.1")).toBe(true);
    expect(validHost("1.2.3")).toBe(false);
    expect(validHost("example.123")).toBe(false);
  });

  it("read an address the window gives as a link's, and nothing more", () => {
    expect(parseAddress("203.0.113.24:27016")).toEqual({ host: "203.0.113.24", port: 27016 });
    expect(parseAddress("play.example.com")).toEqual({ host: "play.example.com", port: 27015 });
    for (const text of ["203.0.113.24:27016/", "frag16://203.0.113.24", "203.0.113.24:27015;quit", "", "a/b"])
      expect(parseAddress(text)).toBeUndefined();
  });

  it("resolve a host name to the IPv4 address the game's datagrams go to", async () => {
    const find = async (host: string) => (host === "play.example.com" ? "198.51.100.7" : "::1");
    expect(await resolveAddress({ host: "203.0.113.24", port: 1 }, find)).toEqual({ host: "203.0.113.24", port: 1 });
    expect(await resolveAddress({ host: "play.example.com", port: 27016 }, find)).toEqual({
      host: "198.51.100.7",
      port: 27016,
    });
    await expect(resolveAddress({ host: "v6.example.com", port: 1 }, find)).rejects.toThrow(/Couldn't find/);
    const fails = async () => Promise.reject(Error("ENOTFOUND"));
    await expect(resolveAddress({ host: "gone.example.com", port: 1 }, fails)).rejects.toThrow(
      "Couldn't find the server gone.example.com.",
    );
  });
});

describe("frag16.com's Play on downloaded client", () => {
  it("opens the server the list names, its address and port read back as they were", () => {
    for (const address of ["203.0.113.7:27015", "play.example.com:27016"]) {
      const server = parseLink(clientLink(address));
      expect(server && formatAddress(server)).toBe(address);
    }
  });
});
