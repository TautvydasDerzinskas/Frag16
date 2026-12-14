// Copying text on a click: the Clipboard API where the page may use it (https, localhost, the desktop app), and the
// older copy command where it may not. Frag16 Server's play page is often plain http on a LAN address, where browsers
// give no Clipboard API. The page passes its own document and clipboard, so this is unit tested.

export type CopyHost = {
  /** navigator.clipboard, where the page has it. */
  clipboard?: Pick<Clipboard, "writeText">;
  document: Pick<Document, "execCommand"> & {
    createElement(tag: "textarea"): HTMLTextAreaElement;
    body: Pick<HTMLElement, "append">;
  };
};

/** Copies `text`; resolves with whether it worked. */
export async function copyText(text: string, host: CopyHost): Promise<boolean> {
  if (host.clipboard) {
    try {
      await host.clipboard.writeText(text);
      return true;
    } catch {
      // Refused (no focus, no permission): the copy command may still work.
    }
  }
  const box = host.document.createElement("textarea");
  box.value = text;
  box.setAttribute("readonly", "");
  box.style.cssText = "position:fixed;inset-block-start:0;opacity:0;pointer-events:none";
  host.document.body.append(box);
  box.select();
  try {
    return host.document.execCommand("copy");
  } catch {
    return false;
  } finally {
    box.remove();
  }
}
