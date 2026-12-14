import { describe, expect, it } from "vitest";
import { copyText, type CopyHost } from "./clipboard";

/** A page whose copy command copies what's selected, and records what was left on the page. */
function host(clipboard?: CopyHost["clipboard"], command: () => boolean = () => true) {
  const copied: string[] = [];
  const onPage = new Set<object>();
  let selected = "";
  const doc: CopyHost["document"] = {
    createElement: () => {
      const box = {
        value: "",
        style: { cssText: "" },
        setAttribute: () => {},
        select: () => {
          selected = box.value;
        },
        remove: () => void onPage.delete(box),
      };
      return box as unknown as HTMLTextAreaElement;
    },
    body: { append: (...nodes) => nodes.forEach((node) => onPage.add(node as object)) },
    execCommand: () => {
      const worked = command();
      if (worked) copied.push(selected);
      return worked;
    },
  };
  return { host: { clipboard, document: doc } satisfies CopyHost, copied, onPage };
}

describe("copying a link", () => {
  it("uses the Clipboard API where the page has it", async () => {
    const written: string[] = [];
    const page = host({ writeText: async (text) => void written.push(text) });
    await expect(copyText("https://frag16.com/play/?server=1.2.3.4:27015", page.host)).resolves.toBe(true);
    expect(written).toEqual(["https://frag16.com/play/?server=1.2.3.4:27015"]);
    expect(page.copied).toEqual([]);
  });

  it("falls back to the copy command on plain http, and cleans up after itself", async () => {
    const page = host(undefined);
    await expect(copyText("http://192.168.1.20:8080/servers/main/play/", page.host)).resolves.toBe(true);
    expect(page.copied).toEqual(["http://192.168.1.20:8080/servers/main/play/"]);
    expect(page.onPage.size).toBe(0);
  });

  it("falls back when the Clipboard API refuses", async () => {
    const page = host({
      writeText: async () => {
        throw new DOMException("Document is not focused.", "NotAllowedError");
      },
    });
    await expect(copyText("link", page.host)).resolves.toBe(true);
    expect(page.copied).toEqual(["link"]);
  });

  it("says when neither worked", async () => {
    const page = host(undefined, () => false);
    await expect(copyText("link", page.host)).resolves.toBe(false);
    const throwing = host(undefined, () => {
      throw new Error("copy is not allowed");
    });
    await expect(copyText("link", throwing.host)).resolves.toBe(false);
    expect(throwing.onPage.size).toBe(0);
  });
});
