import { hostingCountry } from "../lib/country";
import css from "../styles/servers.module.scss";

/** One top-layer tooltip for the whole table, outside its scrolling area and the Play menus. */
export function countryFlags(globe: () => SVGSVGElement) {
  const tip = document.createElement("div");
  tip.className = css.tooltip;
  tip.popover = "manual";
  tip.setAttribute("role", "tooltip");
  document.body.append(tip);

  const hide = () => tip.hidePopover();
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") hide();
  });
  document.addEventListener("pointerdown", hide);
  window.addEventListener("scroll", hide, { capture: true, passive: true });
  window.addEventListener("resize", hide);

  function button(code: string | null) {
    const country = hostingCountry(code);
    const flag = document.createElement("button");
    flag.type = "button";
    flag.className = css.country;
    flag.setAttribute("aria-label", country ? `This server is hosted in ${country.name}.` : "Hosting country unknown");
    if (country) {
      const image = document.createElement("img");
      image.alt = "";
      image.width = 32;
      image.height = 24;
      image.loading = "lazy";
      image.addEventListener("error", () => image.replaceWith(globe()), { once: true });
      image.src = country.src;
      flag.append(image);
    } else {
      flag.append(globe());
    }

    const show = () => {
      if (country) {
        const name = document.createElement("strong");
        name.textContent = country.name;
        tip.replaceChildren("This server is hosted in ", name, ".");
      } else {
        tip.textContent = "Hosting country unknown";
      }
      const at = flag.getBoundingClientRect();
      tip.showPopover();
      const above = at.top - tip.offsetHeight - 4;
      tip.style.top = `${above < 4 ? at.bottom + 4 : above}px`;
      tip.style.left = `${Math.max(4, Math.min(at.left - 5, document.documentElement.clientWidth - tip.offsetWidth - 4))}px`;
    };

    flag.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") show();
    });
    flag.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse") hide();
    });
    flag.addEventListener("focus", show);
    flag.addEventListener("blur", hide);
    flag.addEventListener("click", show);
    return flag;
  }

  return { button, hide };
}
