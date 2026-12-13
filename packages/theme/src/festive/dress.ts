// Dresses Frag16's mark for the reader's festive day, in Frag16 Server's title bar and frag16.com's header: the day's
// mark (marks.ts) in place of the plain one, at the same size so nothing moves; the card that names the day
// (about.ts), opened by pointing at the mark, by keyboard focus, or by pressing and holding it on a touch screen; and
// the tab icon. It looks again after each local midnight and when the page is shown again (watch.ts). The card's look
// is scss/_festive.scss.
import { festiveCard, type FestiveCard } from "./about.ts";
import { festiveSpanOn, type FestiveDay, type FestiveSpan } from "./days.ts";
import { faviconHref, markSvg } from "./marks.ts";
import { watchLocalDay } from "./watch.ts";

export type DressOptions = {
  /** Holds the plain mark, which the festive one replaces while the day lasts: a `.festive-host`. */
  host: HTMLElement;
  /** What keyboard focus reaches: a link around the host, or else the host itself, made focusable for the day. */
  focus?: HTMLElement;
  /** The page's tab icon, if it has one. */
  icon?: HTMLLinkElement | null;
  /** The mark's size in pixels if the plain one isn't laid out to measure (in a hidden page). Otherwise the festive
   * mark takes the plain one's drawn size, whatever the page's styles made of it, so nothing moves. */
  size: number;
  /** Today; a test's own clock. */
  now?: () => Date;
};

/** How long a press on a touch screen takes to open the card. */
export const HOLD_MS = 500;

/** Whether two spans are the same days of the same festive day. */
export const sameSpan = (a: FestiveSpan | null, b: FestiveSpan | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.day === b.day &&
    a.first.getTime() === b.first.getTime() &&
    a.last.getTime() === b.last.getTime());

let cards = 0;

/** Sizes an inline mark from script, which outranks any stylesheet (Frag16 Server's shell sizes logo icons to 20 px)
 * and, unlike a style attribute, passes a strict content policy. */
function sizeMark(svg: Element | null, size: number): void {
  if (!(svg instanceof SVGSVGElement)) return;
  svg.style.width = `${size}px`;
  svg.style.height = `${size}px`;
}

/** The plain mark's drawn width, or `fallback` when it has none: the page is hidden. */
export function drawnSize(
  host: { firstElementChild: { getBoundingClientRect(): { width: number } } | null },
  fallback: number,
): number {
  const width = host.firstElementChild?.getBoundingClientRect().width ?? 0;
  return width > 0 ? Math.round(width * 100) / 100 : fallback;
}

/** The card: the dressed mark again, larger, then the day's name, what it is and its days. */
function cardElement(id: string, day: FestiveDay, card: FestiveCard): HTMLElement {
  const root = document.createElement("span");
  root.className = "festive-card";
  root.id = id;
  root.setAttribute("role", "tooltip");
  const picture = document.createElement("span");
  picture.className = "festive-card__picture";
  picture.innerHTML = markSvg(day, 36);
  sizeMark(picture.firstElementChild, 36);
  const text = document.createElement("span");
  text.className = "festive-card__text";
  const name = document.createElement("strong");
  name.textContent = card.name;
  const when = document.createElement("span");
  when.className = "festive-card__when";
  when.textContent = card.when;
  text.append(name, card.about, when);
  root.append(picture, text);
  return root;
}

/**
 * Dresses `host` for today's festive day, if any, and keeps it dressed for the right day. Returns the stop, which
 * puts the plain mark and tab icon back.
 */
export function dressForToday({
  host,
  focus = host,
  icon = null,
  size,
  now = () => new Date(),
}: DressOptions): () => void {
  const plainMark = host.innerHTML;
  const plainIcon = icon?.getAttribute("href") ?? null;
  const describedBy = focus.getAttribute("aria-describedby");
  let shown: FestiveSpan | null = null;
  let undress = () => {};

  function dress(span: FestiveSpan): () => void {
    const card = festiveCard(span, navigator.language);
    const id = `festive-card-${++cards}`;
    const listening = new AbortController();
    const { signal } = listening;
    const drawn = drawnSize(host, size);
    host.innerHTML = markSvg(span.day, drawn);
    sizeMark(host.firstElementChild, drawn);
    host.append(cardElement(id, span.day, card));
    host.dataset.festive = span.day;
    if (focus === host) {
      host.tabIndex = 0;
      host.setAttribute("role", "img");
      host.setAttribute("aria-label", card.label);
    }
    focus.setAttribute("aria-describedby", describedBy ? `${describedBy} ${id}` : id);

    // Press and hold on a touch screen: the card opens, and the click that ends the press doesn't follow a link.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pressing = false;
    let held = false;
    const release = () => {
      pressing = false;
      clearTimeout(timer);
    };
    host.addEventListener(
      "pointerdown",
      (event) => {
        held = false;
        if (event.pointerType === "mouse") return;
        pressing = true;
        clearTimeout(timer);
        timer = setTimeout(() => {
          held = true;
          delete host.dataset.dismissed;
          host.dataset.open = "";
        }, HOLD_MS);
      },
      { signal },
    );
    for (const type of ["pointerup", "pointercancel", "pointerleave"]) host.addEventListener(type, release, { signal });
    host.addEventListener(
      "contextmenu",
      (event) => {
        if (pressing || held) event.preventDefault();
      },
      { signal },
    );
    focus.addEventListener(
      "click",
      (event) => {
        if (!held) return;
        held = false;
        event.preventDefault();
      },
      { signal, capture: true },
    );
    // A press anywhere else closes it; Escape puts it away until the mark is pointed at or focused afresh.
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (!(event.target instanceof Node && host.contains(event.target))) delete host.dataset.open;
      },
      { signal },
    );
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return;
        if (!("open" in host.dataset) && !host.matches(":hover") && !focus.matches(":focus-visible")) return;
        delete host.dataset.open;
        host.dataset.dismissed = "";
      },
      { signal },
    );
    const undismiss = () => {
      delete host.dataset.dismissed;
    };
    host.addEventListener("pointerenter", undismiss, { signal });
    focus.addEventListener("focus", undismiss, { signal });

    return () => {
      listening.abort();
      clearTimeout(timer);
      host.innerHTML = plainMark;
      for (const key of ["festive", "open", "dismissed"]) delete host.dataset[key];
      if (focus === host) for (const name of ["tabindex", "role", "aria-label"]) host.removeAttribute(name);
      if (describedBy) focus.setAttribute("aria-describedby", describedBy);
      else focus.removeAttribute("aria-describedby");
    };
  }

  const update = () => {
    const today = festiveSpanOn(now());
    if (sameSpan(today, shown)) return;
    undress();
    shown = today;
    if (icon && plainIcon !== null) icon.setAttribute("href", today ? faviconHref(today.day) : plainIcon);
    undress = today ? dress(today) : () => {};
  };

  update();
  const stopWatching = watchLocalDay(update);
  return () => {
    stopWatching();
    undress();
    shown = null;
    if (icon && plainIcon !== null) icon.setAttribute("href", plainIcon);
  };
}
