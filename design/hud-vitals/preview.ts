// Rebuild the local, file:// preview with node_modules/.bin/esbuild design/hud-vitals/preview.ts --bundle --minify --outfile=design/hud-vitals/preview.js
import { SKILL_EFFECTS } from "../../apps/web/lib/game/match/war3Skills";
const designs = [
  ["A", "Glass", "Continuous bars with a red damage flash.", "Compact", "One panel shows every effect at once."],
  ["B", "Gauges", "Circular meters around each symbol.", "Rows", "The in-game menu leaves space between translucent rows."],
  ["C", "Stripes", "Slanted segments and a larger ammo count.", "Focus", "One effect at a time. Hover or use Tab to preview."],
] as const;
const skills = [
  ["Invisibility", "2 → 3"],
  ["Devotion Aura", "1 → 2"],
  ["Bash", "2 → 3"],
  ["Teleport", "Ultimate"],
] as const;
const get = <T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document) => root.querySelector<T>(selector)!;
const each = (selector: string, change: (el: HTMLElement) => void) => document.querySelectorAll<HTMLElement>(selector).forEach(change);
const body = document.body;
const war = get<HTMLInputElement>("#war");
const skillToggle = get("#choose");
const statusLine = get("[role=status]");
const icon = (id: string) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const labels = {hp:"HP", armor:"Armor", ammo:"AK-47"};
function meter(kind: keyof typeof labels) {
  return `<div class="meter ${kind}">
    <div class="dial"><span>${icon(kind)}</span></div>
    <div class="value"><b></b>${kind === 'ammo' ? '<em>/ <span></span></em>' : ''}<small>${labels[kind]}</small></div>
    <div class="rail"><i></i></div>
    ${kind === 'hp' ? '<div class="blood"><i></i><i></i><i></i><i></i></div>' : ''}
  </div>`;
}
for (const [id, name] of designs) {
  const scene = get<HTMLTemplateElement>("#scene").content.cloneNode(true) as DocumentFragment;
  get("article", scene).dataset.id = id;
  get(".open b", scene).textContent = id;
  get(".open span", scene).textContent = name;
  get(".open", scene).onclick = () => show(id);
  get(".vitals", scene).innerHTML = meter("hp") + meter("armor");
  get(".rounds", scene).innerHTML = meter("ammo");
  get(".picker",scene).insertAdjacentHTML("beforeend",skills.map(([title,rank],i)=>
    `<button data-index="${i}"><kbd>${i+1}</kbd><b>${title}</b><em>${rank}</em><small>${SKILL_EFFECTS[title]}</small></button>`
  ).join(""));
  get("#views").append(scene);
}
let view = "C";
let skillView = "B";
let picking = false;
function show(next: string) {
  if(picking) skillView=next; else view=next;
  body.classList.toggle("compare", next === "all");
  each("[data-view]", el => el.setAttribute("aria-pressed", String(el.dataset.view === next)));
  for (const [id, name, caption, skillName, menu] of designs) {
    const article = get(`[data-id="${id}"]`);
    article.hidden = next !== "all" && next !== id;
    get(".open span",article).textContent = get(`[data-view="${id}"] span`).textContent = picking ? skillName : name;
    get(".caption p", article).textContent = picking ? menu : caption;
  }
}
each("[data-view]", el => el.onclick = () => show(el.dataset.view!));
let health = 64;
const clips = [23, 5];
let slot = 0;
function refresh() {
  const clip = clips[slot]!;
  body.classList.toggle("sidearm", slot === 1);
  body.classList.toggle("wounded", health < 100);
  body.classList.toggle("critical", health <= 25);
  for (const [kind, value, max] of [["hp", health, 100], ["armor", 82, 100], ["ammo", clip, slot ? 7 : 30]] as const) {
    each(`.${kind}`, el => {
      el.style.setProperty("--fill", Math.min(100, 100 * value / max) + "%");
      get(".value b", el).textContent = String(value);
    });
  }
  each(".ammo em span", el => el.textContent = slot ? "28" : "90");
  each(".ammo small", el => el.textContent = slot ? "Deagle" : "AK-47");
  get("#fire").textContent = clip ? "Fire" : "Reload";
}
const alpha = get<HTMLInputElement>("#alpha");
alpha.oninput = () => {
  body.style.setProperty("--opacity", alpha.value + "%");
  get("output").textContent = alpha.value + "%";
};
function restart(name: string) {
  body.classList.remove(name);
  void body.offsetWidth;
  body.classList.add(name);
}
let timer: number | undefined;
function clearEvent() {
  window.clearTimeout(timer);
  delete body.dataset.event;
  body.classList.remove("playing");
  each("[data-event]", el => el.setAttribute("aria-pressed", "false"));
}
function racePanel(enabled: boolean) {
  war.checked = enabled;
  body.classList.toggle("classic", !enabled);
}
function picker(open: boolean) {
  picking = open;
  if (open) {
    clearEvent();
    racePanel(true);
  }
  body.classList.toggle("picking", open);
  skillToggle.setAttribute("aria-pressed", String(open));
  show(picking ? skillView : view);
}
get("#hit").onclick = () => {
  picker(false);
  clearEvent();
  health = Math.max(1, health - 20);
  refresh();
  restart("hit");
  statusLine.textContent = health + " HP";
};
get("#heal").onclick = () => {
  picker(false);
  clearEvent();
  health = 100;
  refresh();
};
get("#swap").onclick = () => {
  picker(false);
  slot = 1 - slot;
  refresh();
};
get("#fire").onclick = () => {
  picker(false);
  clips[slot] = clips[slot] ? clips[slot]! - 1 : slot ? 7 : 30;
  refresh();
  restart("fired");
};
war.onchange = () => {
  clearEvent();
  picker(false);
  racePanel(war.checked);
};
skillToggle.onclick = () => picker(!picking);
each(".later", el => el.onclick = () => { picker(false); skillToggle.focus(); });
function play(event: string, title: string, detail: string, big: string, line: string) {
  picker(false);
  clearEvent();
  if (event !== "streak") racePanel(true);
  if (event === "revive") health = 100;
  if (event === "bonus") health = Math.min(115, health + 15);
  if (event === "ready") body.classList.add("charged");
  refresh();
  each(".message b", el => el.textContent = title);
  each(".message small", el => el.textContent = detail);
  each(".tv b", el => el.textContent = big);
  each(".tv small", el => el.textContent = line);
  each(`button[data-event="${event}"]`, el => el.setAttribute("aria-pressed", "true"));
  statusLine.textContent = title + " " + detail;
  body.dataset.event = event;
  restart("playing");
  timer = window.setTimeout(clearEvent, 3600);
}
const events: Record<string, [string,string,string,string]> = {
  revive: ["Revived", "By Nightshift", "", "Alive"],
  bonus: ["Level 6", "+15 HP", "+15", "HP"],
  ready: ["Teleport ready", "Middle-click to cast", "", "Ready"],
  streak: ["5 kill streak", "", "", ""],
};
each("button[data-event]", el => el.onclick = () => play(el.dataset.event!, ...events[el.dataset.event!]!));
function learn(index: number) {
  const [name, rank] = skills[index]!;
  play("learn", name, index === 3 ? "Ultimate learned" : "Skill upgraded", index === 3 ? "ULT" : rank.slice(-1), "Learned");
  skillToggle.focus();
}
each("[data-index]", el => el.onclick = () => learn(Number(el.dataset.index)));
document.addEventListener("keydown", e => {
  if (!picking || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
  if (/^[1-4]$/.test(e.key)) learn(Number(e.key) - 1);
  if (e.key === "Escape" || e.key === "0") picker(false);
});
show(view);
if(location.hash==="#skills") picker(true);
refresh();
