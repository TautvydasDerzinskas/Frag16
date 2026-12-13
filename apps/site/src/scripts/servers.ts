// The servers page: loads the list, renders the rows the filters let through in the chosen order, keeps the mode and
// the sort in the address, copies addresses, and refreshes while the page is visible. Every server field is
// host-supplied text, so rows are built with textContent only.
import type { ListedMode, ListedServer, ServerList } from "@frag16/protocol";
import { mapPicture } from "@frag16/protocol/maps";
import { nameTile, PICTURES, THUMB } from "../lib/maps";
import {
  ago,
  count,
  fill,
  type Filters,
  isFull,
  isModeFilter,
  isSortKey,
  type ModeFilter,
  modeChoices,
  MODES,
  playersText,
  readView,
  SORTS,
  toggleSort,
  type View,
  viewQuery,
  visible,
} from "../lib/servers";
import css from "../styles/servers.module.scss";
import { fetchServers } from "./api";
import { showLive, showLiveError } from "./live";

/** The list is cached for 30 seconds and checked every 3 minutes; a minute between loads is plenty. */
const REFRESH = 60_000;
const SVG = "http://www.w3.org/2000/svg";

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

/** A mode's icon in its sunken well, from the page's symbols (components/ModeIcons.astro). */
function modeIcon(mode: ListedMode): HTMLSpanElement {
  const well = element("span", css.well);
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG, "use");
  use.setAttribute("href", `#mode-${mode}`);
  svg.append(use);
  well.append(svg);
  return well;
}

/** The map's name on a tile coloured by its type, for a map without a picture or one that didn't load. */
function nameTileOf(map: string): HTMLSpanElement {
  const { kind, tag, name } = nameTile(map);
  const tile = element("span", `${css.thumb} ${css.tile}`);
  tile.dataset.kind = kind;
  tile.style.setProperty("--chars", String(name.length));
  tile.setAttribute("aria-hidden", "true");
  if (tag) tile.append(element("small", undefined, tag));
  tile.append(element("b", undefined, name));
  return tile;
}

/** The map's thumbnail: its picture, loaded when the row scrolls near, or its name tile. Always 48 × 30. */
function thumbnail(map: string): HTMLElement {
  const picture = mapPicture(map, "thumb", PICTURES);
  if (!picture) return nameTileOf(map);
  const image = element("img", css.thumb);
  image.src = picture.src;
  image.alt = "";
  image.width = THUMB.width;
  image.height = THUMB.height;
  image.loading = "lazy";
  image.decoding = "async";
  image.addEventListener("error", () => image.replaceWith(nameTileOf(map)), { once: true });
  return image;
}

function row(server: ListedServer): HTMLTableRowElement {
  const tr = element("tr", isFull(server) ? css.full : undefined);

  const name = element("td", css.name);
  if (server.country) name.append(element("span", css.country, server.country));
  name.append(document.createTextNode(server.name));

  const mode = element("td", css.mode);
  const modeLine = element("span");
  modeLine.append(modeIcon(server.mode), element("span", undefined, MODES[server.mode]));
  mode.append(modeLine);

  const players = element("td", css.players);
  const wrap = element("span");
  const bar = element("span", css.bar);
  bar.setAttribute("aria-hidden", "true");
  const level = element("i");
  level.style.width = `${fill(server)}%`;
  bar.append(level);
  wrap.append(bar, document.createTextNode(playersText(server)));
  players.append(wrap);

  const map = element("td", css.map);
  const mapLine = element("span");
  mapLine.append(thumbnail(server.map), element("span", undefined, server.map));
  map.append(mapLine);

  const address = element("td", css.address);
  const line = element("span");
  line.append(element("code", undefined, server.address), copyButton(server.address));
  address.append(line);

  const version = element("td", css.version, server.version);

  tr.append(name, mode, players, map, address, version);
  return tr;
}

const modeLabel = (mode: ModeFilter): string => (mode === "all" ? "All modes" : MODES[mode]);

export function start(): void {
  const rows = document.querySelector<HTMLTableSectionElement>("[data-rows]");
  const message = document.querySelector<HTMLElement>("[data-message]");
  const updated = document.querySelector<HTMLElement>("[data-updated]");
  const query = document.querySelector<HTMLInputElement>("[data-query]");
  const modeSelect = document.querySelector<HTMLSelectElement>("[data-mode]");
  const sortSelect = document.querySelector<HTMLSelectElement>("[data-sort]");
  const hideEmpty = document.querySelector<HTMLInputElement>("[data-hide-empty]");
  const hideFull = document.querySelector<HTMLInputElement>("[data-hide-full]");
  const refresh = document.querySelector<HTMLButtonElement>("[data-refresh]");
  const headers = [...document.querySelectorAll<HTMLTableCellElement>("th[data-column]")];
  if (!rows || !message || !updated || !query || !modeSelect || !sortSelect || !hideEmpty || !hideFull || !refresh) {
    return;
  }

  let list: ServerList | undefined;
  let loading: AbortController | undefined;
  let view: View = readView(location.search);

  const say = (text: string, error = false) => {
    message.textContent = text;
    if (css.error) message.classList.toggle(css.error, error);
  };

  const filters = (): Filters => ({
    query: query.value,
    hideEmpty: hideEmpty.checked,
    hideFull: hideFull.checked,
    mode: view.mode,
  });

  /** The headers' arrows and aria-sort, and the phone's drop-down, for the current sort. */
  const showSort = () => {
    for (const th of headers) {
      const on = th.dataset.column === view.sort.key;
      if (on) th.setAttribute("aria-sort", view.sort.dir === "asc" ? "ascending" : "descending");
      else th.removeAttribute("aria-sort");
      const arrow = th.querySelector(`.${css.arrow}`);
      if (arrow) arrow.textContent = on ? (view.sort.dir === "asc" ? "▲" : "▼") : "";
    }
    sortSelect.value = view.sort.key;
  };

  const showModes = () => {
    const choices = modeChoices(list?.servers ?? [], filters());
    modeSelect.replaceChildren(
      ...choices.map(({ mode, count: n }) => {
        // Counts once the list is in; before that, just the names.
        const option = element("option", undefined, list ? `${modeLabel(mode)} (${n})` : modeLabel(mode));
        option.value = mode;
        return option;
      }),
    );
    modeSelect.value = view.mode;
  };

  const render = () => {
    showSort();
    showModes();
    if (!list) return;
    const shown = visible(list.servers, filters(), view.sort);
    rows.replaceChildren(...shown.map(row));
    if (list.servers.length === 0) say("No servers online right now. Host one, and it shows up here.");
    else if (shown.length === 0) say(`None of the ${count(list.servers.length, "server")} match.`);
    else say("");
  };

  /** A new mode or sort: shown at once, and kept in the address for links and the back button's page. */
  const change = (next: Partial<View>) => {
    view = { ...view, ...next };
    history.replaceState(history.state, "", `${location.pathname}${viewQuery(view)}${location.hash}`);
    render();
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
  modeSelect.addEventListener("change", () => {
    if (isModeFilter(modeSelect.value)) change({ mode: modeSelect.value });
  });
  sortSelect.addEventListener("change", () => {
    const key = sortSelect.value;
    if (isSortKey(key)) change({ sort: { key, dir: SORTS[key].dir } });
  });
  for (const th of headers) {
    th.querySelector("button")?.addEventListener("click", () => {
      const key = th.dataset.column;
      if (isSortKey(key)) change({ sort: toggleSort(view.sort, key) });
    });
  }
  refresh.addEventListener("click", () => void load());
  setInterval(tick, 10_000);
  setInterval(() => {
    if (document.visibilityState === "visible") void load();
  }, REFRESH);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && list && Date.now() - list.generatedAt > REFRESH) void load();
  });
  render();
  void load();
}
