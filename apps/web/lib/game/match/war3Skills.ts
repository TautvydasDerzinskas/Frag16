import { keyAllowed, type TextMenu } from "./menu";

// Short effects for the trainable skills and ultimates in War3FT's English SKILL_I entries.
// Match by name since Chameleon mixes races, and the menu omits fully trained skills.
export const SKILL_EFFECTS: Readonly<Record<string, string>> = {
  "Vampiric Aura": "Recover HP when you hit an enemy.",
  "Unholy Aura": "Move faster.",
  Levitation: "Jump higher. Toggle with H.",
  "Suicide Bomber": "Explode on death, hurting nearby foes.",
  Invisibility: "Fade from sight, especially with a knife.",
  "Devotion Aura": "Start each round with extra HP.",
  Bash: "Hits can briefly stun an enemy.",
  Teleport: "Teleport to where you aim.",
  "Critical Strike": "Hits can deal bonus damage.",
  "Critical Grenade": "HE grenades deal more damage.",
  "Equipment Reincarnation": "Chance to recover your gear after death.",
  "Chain Lightning": "Lightning jumps between nearby foes.",
  Evasion: "Chance to dodge incoming shots.",
  "Thorns Aura": "Reflect damage back at attackers.",
  "Trueshot Aura": "Each shot deals extra damage.",
  "Entangle Roots": "Root an enemy in place.",
  Phoenix: "May revive the first teammate to die.",
  Banish: "May trap attackers in an astral prison.",
  "Siphon Mana": "Steal money when you hit an enemy.",
  Immolate: "Burn an enemy over time.",
  "Healing Wave": "Heal yourself and nearby teammates.",
  Hex: "Hits may slow foes and block abilities.",
  "Serpent Ward": "Press H to plant a ward that hurts foes.",
  "Big Bad Voodoo": "Become briefly invincible.",
  "Fan of Knives": "Chance to spawn as a disguised mole.",
  Blink: "Chance to block enemy ultimates.",
  "Shadow Strike": "Hits may launch a poisoned dagger.",
  Vengeance: "Return to spawn, even after death.",
  Impale: "Hits can launch enemies into the air.",
  "Spiked Carapace": "Reflect damage and gain armor.",
  "Carrion Beetles": "Beetles may attack your target.",
  "Locust Swarm": "Send a swarm to attack an enemy.",
};

export type SkillChoice = { key: number; name: string; effect: string; rank: string; disabled: boolean };

/** MENU_SelectSkill sends the proposed level, with the key mask determining eligibility.
 * Keep unfamiliar or translated menus intact for the generic renderer. */
export function war3SkillMenu(menu: TextMenu, keys: number): SkillChoice[] | undefined {
  if (menu.title !== "Select Skill:" || menu.notes.length || menu.items.at(-1)?.key !== 10) return;
  const choices: SkillChoice[] = [];
  for (const item of menu.items.slice(0, -1)) {
    if (item.section || item.key < 1 || item.key > 9) return;
    const match = /^(?:(.+) Level ([123])|Ultimate: (.+))$/.exec(item.label);
    const name = match?.[1] ?? match?.[3];
    if (!name || !Object.hasOwn(SKILL_EFFECTS, name)) return;
    const level = Number(match?.[2]);
    choices.push({
      key: item.key,
      name,
      effect: SKILL_EFFECTS[name]!,
      rank: level ? `${level - 1} → ${level}` : "Ultimate",
      disabled: item.disabled || !keyAllowed(keys, item.key),
    });
  }
  return choices.length ? choices : undefined;
}
