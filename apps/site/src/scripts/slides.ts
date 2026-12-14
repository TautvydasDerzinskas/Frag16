// The site's slideshows (design/site-slides-downloads.html: the home page's game pictures, 1A, the control page tour,
// 2C, and the Downloads page's systems, 3C). Each is an element holding:
//   [data-slide]           the pictures or panels, all but the shown one hidden
//   [data-go="<n>"]        a dot or a tab that shows picture n: aria-current, or aria-selected for role="tab"
//   [data-step="-1"|"1"]   the arrows
//   [data-stage]           where a sideways swipe moves it (the pictures); without one, swipes don't
// The arrow keys, Home and End move it from anywhere inside, or with tabs, from the tabs (as tabs do).
// data-auto="<ms>" moves it on by itself, paused under the pointer, with focus inside or in a hidden tab, never with
// reduced motion, and no more once someone moves it themselves. Elements with data-slides start by themselves, on
// their first picture; others start from their page's script.
import { keyStep, swipeStep, wrap } from "../lib/slides";

export function slideshow(root: HTMLElement, first = 0): void {
  const slides = [...root.querySelectorAll<HTMLElement>("[data-slide]")];
  const goers = [...root.querySelectorAll<HTMLElement>("[data-go]")];
  const count = slides.length;
  if (count < 2) return;
  let at = 0;
  let timer: number | undefined;

  /** The picture after the shown one starts loading, so it's there when it's shown. */
  function warm(index: number): void {
    const img = slides[wrap(index, count)]!.querySelector("img");
    if (img?.loading === "lazy") img.loading = "eager";
  }

  function show(index: number, focusTab = false): void {
    at = wrap(index, count);
    slides.forEach((slide, i) => (slide.hidden = i !== at));
    for (const goer of goers) {
      const on = Number(goer.dataset.go) === at;
      if (goer.getAttribute("role") === "tab") {
        goer.setAttribute("aria-selected", String(on));
        goer.tabIndex = on ? 0 : -1;
        if (on && focusTab) goer.focus();
      } else goer.setAttribute("aria-current", String(on));
    }
    warm(at + 1);
  }

  /** Someone moved it: it stays where they put it. */
  function moved(index: number, focusTab = false): void {
    window.clearInterval(timer);
    timer = undefined;
    show(index, focusTab);
  }

  for (const arrow of root.querySelectorAll<HTMLElement>("[data-step]"))
    arrow.addEventListener("click", () => moved(at + Number(arrow.dataset.step)));
  for (const goer of goers) goer.addEventListener("click", () => moved(Number(goer.dataset.go)));
  const tabbed = goers.some((goer) => goer.getAttribute("role") === "tab");
  root.addEventListener("keydown", (event) => {
    const onTab = (event.target as HTMLElement).getAttribute("role") === "tab";
    const to = keyStep(event.key, at, count);
    if (to === undefined || event.altKey || event.ctrlKey || event.metaKey || (tabbed && !onTab)) return;
    event.preventDefault();
    moved(to, onTab);
  });

  const stage = root.querySelector<HTMLElement>("[data-stage]");
  let start: { x: number; y: number } | undefined;
  stage?.addEventListener("pointerdown", (event) => {
    start = event.pointerType === "mouse" ? undefined : { x: event.clientX, y: event.clientY };
  });
  stage?.addEventListener("pointerup", (event) => {
    if (!start) return;
    const step = swipeStep(event.clientX - start.x, event.clientY - start.y);
    start = undefined;
    if (step) moved(at + step);
  });
  stage?.addEventListener("pointercancel", () => (start = undefined));

  const every = Number(root.dataset.auto);
  if (every > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let hovered = false;
    let focused = false;
    root.addEventListener("pointerenter", () => (hovered = true));
    root.addEventListener("pointerleave", () => (hovered = false));
    root.addEventListener("focusin", () => (focused = true));
    root.addEventListener("focusout", (event) => (focused = root.contains(event.relatedTarget as Node | null)));
    timer = window.setInterval(() => {
      if (!hovered && !focused && !document.hidden) show(at + 1);
    }, every);
  }
  show(first);
}

for (const root of document.querySelectorAll<HTMLElement>("[data-slides]")) slideshow(root);
