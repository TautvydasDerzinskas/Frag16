// Runs inline straight after the header (layouts/Site.astro, bundled by build/inline-scripts.ts), so on a festive
// day the mark is dressed before the first paint: design/festive-logo.html, option B. The pages are built ahead of
// time, so the day is read here, from the visitor's own clock and time zone.
import { dressForToday } from "@frag16/theme/src/festive/dress.ts";

const host = document.getElementById("brand-mark");
if (host) {
  dressForToday({
    host,
    focus: host.closest("a") ?? host,
    icon: document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]'),
    // The theme draws inline icons at 1em, so the 30 px logo shows at the wordmark's 19 px.
    size: 19,
  });
}
