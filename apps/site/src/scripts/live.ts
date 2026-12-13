// The status bar's live count: servers online and people playing, filled into `[data-live]` once the list loads.
import type { ServerList } from "@frag16/protocol";
import { count, totals } from "../lib/servers";

export function showLive(list: ServerList): void {
  const { servers, people } = totals(list.servers);
  for (const element of document.querySelectorAll<HTMLElement>("[data-live]")) {
    element.textContent = `● ${count(servers, "server")} online · ${count(people, "player")}`;
    element.dataset.live = servers > 0 ? "on" : "off";
  }
}

export function showLiveError(): void {
  for (const element of document.querySelectorAll<HTMLElement>("[data-live]")) {
    element.textContent = "Server list unavailable";
    element.dataset.live = "off";
  }
}
