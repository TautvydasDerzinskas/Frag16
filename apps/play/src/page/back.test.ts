import { describe, expect, it } from "vitest";
import { backTo, inviteLink, LEFT_KEY, leaveNote } from "./back";

describe("backTo", () => {
  const from = (search: string) => new URL(backTo(search).href, `http://host/servers/2/play/${search}`).pathname;

  it("goes back to the list of servers when the list opened the page", () => {
    expect(backTo("?from=list")).toEqual({ href: "../../../", label: "Back to all servers" });
    expect(from("?from=list")).toBe("/");
  });

  it("goes back to the server's own page otherwise", () => {
    expect(backTo("")).toEqual({ href: "../", label: "Back to Frag16 Server" });
    expect(from("")).toBe("/servers/2/");
    expect(from("?from=elsewhere")).toBe("/servers/2/");
  });

  it("stays under a reverse proxy's sub-path", () => {
    const href = backTo("?from=list").href;
    expect(new URL(href, "https://host/frag16/servers/2/play/?from=list").pathname).toBe("/frag16/");
  });
});

describe("leaveNote", () => {
  it("leaves why the match ended under the key the server's pages read", () => {
    const saved = new Map<string, string>();
    leaveNote({ setItem: (key, value) => saved.set(key, value) }, { server: "Dust", reason: "Kicked by Rookie." });
    expect(LEFT_KEY).toBe("frag16.play.left");
    expect(JSON.parse(saved.get(LEFT_KEY)!)).toEqual({ server: "Dust", reason: "Kicked by Rookie." });
  });

  it("goes on without storage, or with storage that refuses", () => {
    expect(() => leaveNote(null, { server: "Dust", reason: "x" })).not.toThrow();
    const full = {
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    };
    expect(() => leaveNote(full, { server: "Dust", reason: "x" })).not.toThrow();
  });
});

describe("inviteLink", () => {
  it("is the play page itself, without the tab's own way back", () => {
    expect(inviteLink("http://192.168.1.20:8080/servers/2/play/?from=list#x")).toBe(
      "http://192.168.1.20:8080/servers/2/play/",
    );
    expect(inviteLink("https://host/frag16/servers/2/play/")).toBe("https://host/frag16/servers/2/play/");
  });
});
