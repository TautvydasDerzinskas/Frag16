// Which desktop system a visitor is on, so the Downloads page opens on that system's apps. Phones, tablets and
// Chromebooks have no Frag16 app: no answer, and the page says to pick one.
import type { Download } from "./site";

export type System = Download["os"];

export interface Browser {
  /** navigator.userAgent */
  userAgent: string;
  /** navigator.userAgentData?.platform, where the browser has it (Chromium): "Windows", "macOS", "Linux", "Android"… */
  platform?: string | undefined;
  /** navigator.maxTouchPoints: an iPad asks for desktop pages as a Mac, but has a touch screen. */
  touchPoints?: number | undefined;
}

const PHONES = /Android|iPhone|iPad|iPod|Mobile|CrOS/i;

export function systemOf({ userAgent, platform, touchPoints = 0 }: Browser): System | undefined {
  if (platform) {
    if (/^Windows$/i.test(platform)) return "Windows";
    if (/^macOS$/i.test(platform)) return "macOS";
    if (/^Linux$/i.test(platform)) return PHONES.test(userAgent) ? undefined : "Linux";
    return undefined;
  }
  if (PHONES.test(userAgent)) return undefined;
  if (/Windows/i.test(userAgent)) return "Windows";
  if (/Macintosh|Mac OS X/i.test(userAgent)) return touchPoints > 1 ? undefined : "macOS";
  if (/Linux|X11/i.test(userAgent)) return "Linux";
  return undefined;
}
