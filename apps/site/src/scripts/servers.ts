// The servers page: loads the list, renders the rows the filters let through, copies addresses, and refreshes
// while the page is visible. Every server field is host-supplied text, so rows are built with textContent only.
import type { ListedServer, ServerList } from "@frag16/protocol";
import { ago, count, fill, isFull, MODES, playersText, visible, type Filters } from "../lib/servers";
import css from "../styles/servers.module.scss";
import { fetchServers } from "./api";
import { showLive, showLiveError } from "./live";

/** The list is cached for 30 seconds and checked every 3 minutes; a minute between loads is plenty. */
const REFRESH = 60_000;

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function copyButton(address: string): HTMLButtonElement {
  const button = element("button", "button small", "Copy");
  button.type = "button";
  button.setAttribute("aria-label", `Copy ${address}`);
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(address);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Select it";
    }
    setTimeout(() => (button.textContent = "Copy"), 2000);
  });
  return button;
}

function row(server: ListedServer): HTMLTableRowElement {
  const tr = element("tr", isFull(server) ? css.full : undefined);

  const name = element("td", css.name);
  if (server.country) name.append(element("span", css.country, server.country));
  name.append(document.createTextNode(server.name));
  if (server.mode !== "classic") name.append(element("span", css.mode, MODES[server.mode]));

  const players = element("td", css.players);
  const wrap = element("span");
  const bar = element("span", css.bar);
  bar.setAttribute("aria-hidden", "true");
  const level = element("i");
  level.style.width = `${fill(server)}%`;
  bar.append(level);
  wrap.append(bar, document.createTextNode(playersText(server)));
  players.append(wrap);

  const map = element("td", css.map, server.map);

  const address = element("td", css.address);
  const line = element("span");
  line.append(element("code", undefined, server.address), copyButton(server.address));
  address.append(line);

  const version = element("td", css.version, server.version);

  tr.append(name, players, map, address, version);
  return tr;
}

export function start(): void {
  const rows = document.querySelector<HTMLTableSectionElement>("[data-rows]");
  const message = document.querySelector<HTMLElement>("[data-message]");
  const updated = document.querySelector<HTMLElement>("[data-updated]");
  const query = document.querySelector<HTMLInputElement>("[data-query]");
  const hideEmpty = document.querySelector<HTMLInputElement>("[data-hide-empty]");
  const hideFull = document.querySelector<HTMLInputElement>("[data-hide-full]");
  const refresh = document.querySelector<HTMLButtonElement>("[data-refresh]");
  if (!rows || !message || !updated || !query || !hideEmpty || !hideFull || !refresh) return;

  let list: ServerList | undefined;
  let loading: AbortController | undefined;

  const say = (text: string, error = false) => {
    message.textContent = text;
    if (css.error) message.classList.toggle(css.error, error);
  };

  const filters = (): Filters => ({ query: query.value, hideEmpty: hideEmpty.checked, hideFull: hideFull.checked });

  const render = () => {
    if (!list) return;
    const shown = visible(list.servers, filters());
    rows.replaceChildren(...shown.map(row));
    if (list.servers.length === 0) say("No servers online right now. Host one, and it shows up here.");
    else if (shown.length === 0) say(`None of the ${count(list.servers.length, "server")} match.`);
    else say("");
  };

  const tick = () => {
    if (list) updated.textContent = `Checked every 3 minutes · updated ${ago(list.generatedAt, Date.now())}`;
  };

  const load = async () => {
    loading?.abort();
    const controller = new AbortController();
    loading = controller;
    refresh.disabled = true;
    try {
      list = await fetchServers(controller.signal);
      showLive(list);
      render();
      tick();
    } catch (error) {
      if (controller.signal.aborted) return;
      showLiveError();
      if (!list) say("The server list can't be reached right now. Try again in a minute.", true);
      console.error(error);
    } finally {
      if (loading === controller) refresh.disabled = false;
    }
  };

  query.addEventListener("input", render);
  hideEmpty.addEventListener("change", render);
  hideFull.addEventListener("change", render);
  refresh.addEventListener("click", () => void load());
  setInterval(tick, 10_000);
  setInterval(() => {
    if (document.visibilityState === "visible") void load();
  }, REFRESH);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && list && Date.now() - list.generatedAt > REFRESH) void load();
  });
  void load();
}
