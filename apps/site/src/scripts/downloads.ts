// The Downloads page: the systems' tabs open on the visitor's own system, and the Copy button copies the Docker command.
import { systemOf } from "../lib/system";
import { slideshow } from "./slides";

interface UserAgentData {
  platform?: string;
}

const systems = document.querySelector<HTMLElement>("[data-systems]");
if (systems) {
  const data = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData;
  const os = systemOf({
    userAgent: navigator.userAgent,
    platform: data?.platform,
    touchPoints: navigator.maxTouchPoints,
  });
  const tabs = [...systems.querySelectorAll<HTMLElement>("[role=tab]")];
  const at = tabs.findIndex((tab) => tab.dataset.os === os);
  slideshow(systems, Math.max(at, 0));
  const detected = systems.querySelector<HTMLElement>("[data-detected]");
  if (detected) detected.textContent = os ? `Your system looks like ${os}` : "Pick your system";
}

for (const button of document.querySelectorAll<HTMLButtonElement>("[data-copy]")) {
  const source = document.getElementById(button.dataset.copy ?? "");
  const status = button.parentElement?.querySelector<HTMLElement>("[data-copied]");
  if (!source || !navigator.clipboard) continue;
  button.hidden = false;
  let reset: number | undefined;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(source.textContent ?? "");
      button.textContent = "Copied ✓";
      if (status) status.textContent = "Copied the command";
    } catch {
      // Not allowed here: select it, for the keyboard's copy.
      getSelection()?.selectAllChildren(source);
      button.textContent = "Select ✓";
    }
    window.clearTimeout(reset);
    reset = window.setTimeout(() => {
      button.textContent = "Copy";
      if (status) status.textContent = "";
    }, 2000);
  });
}
