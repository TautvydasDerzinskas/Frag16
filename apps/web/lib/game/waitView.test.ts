import { describe, expect, it } from "vitest";
import { refusalNote, titleUntilSeen, waitClock, waitTitle, type TitleDocument } from "./waitView";

/** A tab the test can hide and show. */
function fakeTab(hidden: boolean) {
  const target = new EventTarget();
  const doc = {
    hidden,
    title: "My LAN server · Frag16 Server",
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
  };
  const show = () => {
    doc.hidden = false;
    target.dispatchEvent(new Event("visibilitychange"));
  };
  return { doc: doc as TitleDocument & { hidden: boolean }, show };
}

const base = "My LAN server · Frag16 Server";

describe("the wait's clock", () => {
  it("counts minutes and seconds, then hours", () => {
    expect(waitClock(0)).toBe("0:00");
    expect(waitClock(7_900)).toBe("0:07");
    expect(waitClock(192_000)).toBe("3:12");
    expect(waitClock(3_723_000)).toBe("1:02:03");
    expect(waitClock(-5)).toBe("0:00");
  });
});

describe("the full window's words", () => {
  it("counts the slots when it knows them", () => {
    expect(refusalNote("full", 22)).toBe(
      "All 22 slots are taken. Keep trying, and you'll join as soon as someone leaves.",
    );
    expect(refusalNote("full", null)).toMatch(/^Every slot is taken\./);
  });

  it("tells a server busy with joins from a full one", () => {
    expect(refusalNote("busy", 22)).toMatch(/^Too many players are joining the server at once\./);
  });
});

describe("the tab's title", () => {
  it("says the page is waiting, and when the player got in", () => {
    expect(waitTitle(base, "waiting")).toBe(`Waiting for a slot · ${base}`);
    expect(waitTitle(base, "in")).toBe(`In game · ${base}`);
  });

  it("says it got in until the player comes back to the tab", () => {
    const { doc, show } = fakeTab(true);
    titleUntilSeen(doc, waitTitle(base, "in"), base);
    expect(doc.title).toBe(`In game · ${base}`);
    show();
    expect(doc.title).toBe(base);
  });

  it("leaves the title alone for a player already looking", () => {
    const { doc } = fakeTab(false);
    titleUntilSeen(doc, waitTitle(base, "in"), base);
    expect(doc.title).toBe(base);
  });

  it("puts the title back when the game ends first", () => {
    const { doc, show } = fakeTab(true);
    const cleanUp = titleUntilSeen(doc, waitTitle(base, "in"), base);
    cleanUp();
    expect(doc.title).toBe(base);
    doc.title = "Something else";
    show();
    expect(doc.title).toBe("Something else");
  });
});
