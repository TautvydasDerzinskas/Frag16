// Bundle for a file:// preview with node_modules/.bin/esbuild design/csdm-guns/preview.ts --bundle --minify --outfile=design/csdm-guns/preview.js
import {
  GUN_GROUPS,
  type Loadout,
  findGun,
  loadoutName,
  loadoutKey,
  onSpawn,
} from "../../apps/web/lib/game/match/csdm";

const designs = [
  ["A", "Grid", "Large targets in the middle. Both weapon slots stay in view."],
  ["B", "List", "A compact left menu keeps the crosshair clear."],
  ["C", "Strip", "Six choices along the bottom leave the upper view open."],
] as const;
const icon = (id: string) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const get = (s: string) => document.querySelector<HTMLElement>(s)!;
const scenario = document.querySelector<HTMLSelectElement>("#spawn")!;
const blank = (): Loadout => ({ primary: null, pistol: null });
const pair = { primary: "m4a1", pistol: "usp" };
let kept = blank(),
  draft = blank(),
  equipped = blank();
let late = false,
  open = true,
  layout = "A";
let group: number | null = null;
const name = (slot: keyof Loadout) => findGun(draft[slot], slot)?.name;
// Use the local preview cache made by pictures.ts. Keep the matching outline if an image is unavailable.
const picture = (id: string) => `<img src="../.cache/csdm-guns/${id}.png" draggable="false" alt="" data-gun="${id}">`;
document.addEventListener(
  "error",
  (event) => {
    const img = event.target;
    if (img instanceof HTMLImageElement && img.dataset.gun) img.outerHTML = icon(img.dataset.gun);
  },
  true,
);
function picker() {
  const active = GUN_GROUPS.find((g) => g.key === group);
  const title = active?.slot === "pistol" ? "Choose a pistol" : (active?.title ?? "Choose a category");
  const choices = active
    ? active.guns.map((g) => ({ id: g.id, label: g.name, count: "", on: draft[active.slot] === g.id }))
    : GUN_GROUPS.map((g) => ({ id: g.icon, label: g.title, count: String(g.guns.length), on: false }));
  return `<section class="picker" data-step="${active?.slot ?? "primary"}">
    <div class="banner">
      <div class="title" role="img" aria-label="CSDM · Deathmatch">
        <svg viewBox="0 0 264 80" aria-hidden="true"><use href="#letters"/></svg>
        <strong>Deathmatch</strong>
      </div>
      <button data-key="Escape" aria-label="Close picker">×</button>
    </div>
    <div class="slots">${(["primary", "pistol"] as const)
      .map(
        (slot) => `<button data-slot="${slot}" aria-pressed="${slot === (active?.slot ?? "primary")}">
      <small>${slot}</small><strong>${name(slot) ?? (slot === "primary" ? "Select weapon" : "Team default")}</strong></button>`,
      )
      .join("")}</div>
    <div class="top">${icon("loop")}<h2>${title}</h2></div>
    <div class="choices">${choices
      .map(
        (item, i) => `<button data-key="${i + 1}" class="${item.on ? "chosen" : ""}">
      <kbd>${i + 1}</kbd>${active ? picture(item.id) : icon(item.id)}<b>${item.label}</b>${item.count ? `<em>${item.count}</em>` : ""}</button>`,
      )
      .join("")}</div>
    <footer><span>${late ? "Applies next spawn" : "Equip now"}</span>
      ${active ? '<button data-key="Backspace">← Back</button>' : ""}
      ${draft.primary ? '<button class="confirm" data-key="Enter">Enter · Equip</button>' : '<button data-key="Escape">Esc · Close</button>'}</footer>
  </section>`;
}
function refresh() {
  const detail = open
    ? picker()
    : `<button class="quick" data-key="b">${icon("loop")}<span><small>${late ? "Next spawn" : "Your guns"}</small>${loadoutName(kept)}</span><kbd>B</kbd> Change</button>`;
  for (const [id] of designs) get(`#${id} .overlay`).innerHTML = detail;
  const weapon = findGun(equipped.primary, "primary") ?? findGun(equipped.pistol, "pistol");
  for (const ammo of document.querySelectorAll(".ammo"))
    ammo.innerHTML = icon(weapon?.id ?? "usp") + (weapon?.name ?? "USP");
  get("[role=status]").textContent = open ? get("h2").textContent : loadoutName(kept);
}
function show(next: string) {
  layout = next;
  document.body.classList.toggle("compare", layout === "all");
  for (const [id] of designs) get("#" + id).hidden = next !== "all" && next !== id;
  for (const el of document.querySelectorAll<HTMLElement>("nav button"))
    el.setAttribute("aria-pressed", String(el.dataset.layout === layout));
}
function reset() {
  late = scenario.value === "late";
  kept = scenario.value === "fresh" ? blank() : scenario.value === "pistol" ? { primary: null, pistol: "usp" } : pair;
  equipped = kept;
  draft = { ...kept };
  open = late || !!onSpawn(false, kept).open;
  group = null;
  refresh();
}
function step(key: string) {
  if (!open) {
    if (key !== "b") return;
    open = true;
    draft = { ...kept };
    group = null;
  } else if (key === "primary") group = null;
  else if (key === "pistol") group = 1;
  else {
    const digit = /^[1-6]$/.test(key) ? Number(key) : null;
    const { screen, take } = loadoutKey({ group, draft }, key === "b" ? "KeyB" : key, digit);
    if (take) {
      kept = take;
      if (!late) equipped = kept;
    }
    open = !!screen;
    group = screen?.group ?? null;
    draft = screen?.draft ?? kept;
  }
  refresh();
}
for (const [id, title, caption] of designs) {
  get("#views").insertAdjacentHTML(
    "beforeend",
    `<article id="${id}">
    <div class="caption"><button data-layout="${id}">${id} &nbsp; ${title}</button><span>${caption}</span></div>
    <div class="scene">
      <div class="match"><strong>FREE FOR ALL</strong> 14:36</div>
      <div class="cross"></div><div class="health">✚ &nbsp;100 &nbsp; <span>HP</span></div><div class="ammo"></div>
      <div class="overlay"></div>
    </div></article>`,
  );
}
document.addEventListener("click", (e) => {
  if (!(e.target instanceof Element)) return;
  const button = e.target.closest("button");
  if (!button) return;
  const { key, layout, slot } = button.dataset;
  if (layout) show(layout);
  else if (key || slot) step((key ?? slot)!);
});
document.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLSelectElement || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
  if (e.key === "Enter" && e.target instanceof HTMLButtonElement && e.target.matches(":focus-visible")) return;
  if (!["b", "Backspace", "Enter", "Escape"].includes(e.key) && !/^[1-6]$/.test(e.key)) return;
  e.preventDefault();
  step(e.key);
});
scenario.onchange = reset;
get("#restart").onclick = reset;
get("#respawn").onclick = () => {
  group = null;
  late = false;
  equipped = kept;
  draft = { ...kept };
  open = !kept.primary;
  refresh();
};
show("A");
reset();
